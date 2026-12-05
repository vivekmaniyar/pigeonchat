const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const helpers = require("./helpers");
const request = require("supertest");
const { io: connect } = require("socket.io-client");
const { createApp } = require("../createApp");
const { attachSocket } = require("../socket");
const User = require("../Models/user");

const { registerUser, createAdmin, auth } = helpers;

let app;
let server;
let url;
const sockets = [];

before(async () => {
  await helpers.startDb();
  app = createApp({ logRequests: false });
  server = app.listen(0);
  app.set("io", attachSocket(server, { corsOrigin: "*" }));
  url = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  sockets.forEach((s) => s.close());
  app.get("io").close();
  await new Promise((resolve) => server.close(resolve));
  await helpers.stopDb();
});

beforeEach(helpers.clearDb);

function open(token) {
  const socket = connect(url, {
    auth: token ? { token } : {},
    transports: ["websocket"],
    reconnection: false,
  });
  sockets.push(socket);
  return socket;
}

const once = (socket, event, ms = 3000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for ${event}`)), ms);
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });

// Resolves true if the event does NOT arrive within the window.
const never = (socket, event, ms = 300) =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(true), ms);
    socket.once(event, () => {
      clearTimeout(timer);
      resolve(false);
    });
  });

test("connections without a valid token are refused", async () => {
  const err = await once(open(null), "connect_error");
  assert.equal(err.message, "Unauthorized");
  const err2 = await once(open("forged"), "connect_error");
  assert.equal(err2.message, "Unauthorized");
});

test("a message posted over REST reaches the other member, not outsiders", async () => {
  const [a, b, outsider] = [
    await registerUser(app),
    await registerUser(app),
    await registerUser(app),
  ];
  const chat = (await request(app).post("/chats/getchat").set(auth(a)).send({ user: b._id })).body;

  const sb = open(b.token);
  const so = open(outsider.token);
  await Promise.all([once(sb, "connected"), once(so, "connected")]);

  const received = once(sb, "message recieved");
  const outsiderGotNothing = never(so, "message recieved");
  await request(app)
    .post("/messages")
    .set(auth(a))
    .send({ chatId: chat._id, message: "hello" })
    .expect(201);

  assert.equal((await received).message, "hello");
  assert.equal(await outsiderGotNothing, true);
});

test("call invites go to chat members with the server-verified caller name", async () => {
  const [a, b, outsider] = [
    await registerUser(app),
    await registerUser(app),
    await registerUser(app),
  ];
  const chat = (await request(app).post("/chats/getchat").set(auth(a)).send({ user: b._id })).body;

  const sa = open(a.token);
  const sb = open(b.token);
  const so = open(outsider.token);
  await Promise.all([once(sa, "connected"), once(sb, "connected"), once(so, "connected")]);

  // An outsider can't ring members of a chat they're not in.
  const noCall = never(sb, "receive call");
  so.emit("send invite", { chatId: chat._id });
  assert.equal(await noCall, true);

  const call = once(sb, "receive call");
  sa.emit("send invite", { chatId: chat._id, from: "someone-else" });
  assert.deepEqual(await call, { from: a.username, channel: chat._id });
});

test("typing events only reach sockets in the chat room", async () => {
  const [a, b, outsider] = [
    await registerUser(app),
    await registerUser(app),
    await registerUser(app),
  ];
  const chat = (await request(app).post("/chats/getchat").set(auth(a)).send({ user: b._id })).body;

  const sa = open(a.token);
  const sb = open(b.token);
  const so = open(outsider.token);
  await Promise.all([once(sa, "connected"), once(sb, "connected"), once(so, "connected")]);

  const joined = await Promise.all([sa, sb, so].map((s) => s.emitWithAck("join chat", chat._id)));
  assert.deepEqual(joined, [true, true, false]);

  const typing = once(sb, "typing");
  const outsiderNoTyping = never(so, "typing");
  sa.emit("typing", chat._id);
  assert.equal(await typing, chat._id);
  assert.equal(await outsiderNoTyping, true);
});

test("a removed member's socket stops getting the group's typing events", async () => {
  const [admin, b] = [await registerUser(app), await registerUser(app)];
  const group = (
    await request(app)
      .post("/chats")
      .set(auth(admin))
      .send({ chatName: "Team", isGroupChat: true, users: [b._id] })
  ).body;

  const sa = open(admin.token);
  const sb = open(b.token);
  await Promise.all([once(sa, "connected"), once(sb, "connected")]);
  await Promise.all([sa, sb].map((s) => s.emitWithAck("join chat", group._id)));

  await request(app)
    .delete(`/chats/removeuser/${group._id}`)
    .set(auth(admin))
    .send({ user: b.username })
    .expect(200);

  const noTyping = never(sb, "typing");
  sa.emit("typing", group._id);
  assert.equal(await noTyping, true);
});

test("blocking a user disconnects their open sockets", async () => {
  const admin = await createAdmin();
  const user = await registerUser(app);
  const socket = open(user.token);
  await once(socket, "connected");

  const disconnected = once(socket, "disconnect");
  const agent = request.agent(app);
  await agent.post("/adminlogin").type("form").send(admin).expect(302);
  await agent.post("/blockuser").type("form").send({ username: user.username }).expect(302);
  await disconnected;
});

test("a blocked user's invite is dropped even if their socket is still open", async () => {
  const [a, b] = [await registerUser(app), await registerUser(app)];
  const chat = (await request(app).post("/chats/getchat").set(auth(a)).send({ user: b._id })).body;
  const sa = open(a.token);
  const sb = open(b.token);
  await Promise.all([once(sa, "connected"), once(sb, "connected")]);

  // Block directly in the database, so the socket is not disconnected: this
  // is the window between the block being saved and the disconnect.
  await User.updateOne({ _id: a._id }, { isBlocked: true });
  const noCall = never(sb, "receive call");
  sa.emit("send invite", { chatId: chat._id });
  assert.equal(await noCall, true);
});

// --- Video call signaling ---

async function directChat(a, b) {
  return (await request(app).post("/chats/getchat").set(auth(a)).send({ user: b._id })).body;
}

async function connected(...users) {
  const list = users.map((u) => open(u.token));
  await Promise.all(list.map((s) => once(s, "connected")));
  return list;
}

const join = (socket, chatId, media = { audio: true, video: true }) =>
  socket.emitWithAck("call:join", { chatId, ...media });

test("joining a call lists the peers already in it and announces the newcomer", async () => {
  const [a, b] = [await registerUser(app), await registerUser(app)];
  const chat = await directChat(a, b);
  const [sa, sb] = await connected(a, b);

  const first = await join(sa, chat._id.toUpperCase(), { audio: true, video: false });
  assert.equal(first.ok, true);
  assert.equal(first.channel, chat._id);
  assert.deepEqual(first.peers, []);

  const announced = once(sa, "call:peer-joined");
  const second = await join(sb, chat._id);
  assert.deepEqual(second.peers, [
    {
      peerId: sa.id,
      userId: a._id,
      username: a.username,
      audio: true,
      video: false,
      screen: false,
    },
  ]);
  assert.deepEqual(await announced, {
    peerId: sb.id,
    userId: b._id,
    username: b.username,
    audio: true,
    video: true,
    screen: false,
  });
});

test("outsiders can't join a call", async () => {
  const [a, b, outsider] = [
    await registerUser(app),
    await registerUser(app),
    await registerUser(app),
  ];
  const chat = await directChat(a, b);
  const [sa, so] = await connected(a, outsider);
  await join(sa, chat._id);

  const noJoin = never(sa, "call:peer-joined");
  const res = await join(so, chat._id);
  assert.equal(res.ok, false);
  assert.equal(await noJoin, true);
  assert.equal((await join(so, "not-an-id")).ok, false);
});

test("signals are relayed between participants of the same call only", async () => {
  const [a, b, c, d] = [
    await registerUser(app),
    await registerUser(app),
    await registerUser(app),
    await registerUser(app),
  ];
  const chat = await directChat(a, b);
  const other = await directChat(c, d);
  const [sa, sb, sc] = await connected(a, b, c);
  await join(sa, chat._id);
  await join(sb, chat._id);
  await join(sc, other._id);

  const offer = once(sb, "call:signal");
  sa.emit("call:signal", {
    to: sb.id,
    description: { type: "offer", sdp: "v=0", extra: "dropped" },
    from: "spoofed",
  });
  assert.deepEqual(await offer, { from: sa.id, description: { type: "offer", sdp: "v=0" } });

  const candidate = once(sa, "call:signal");
  sb.emit("call:signal", {
    to: sa.id,
    candidate: { candidate: "candidate:1 1 udp 1 1.2.3.4 5 typ host", sdpMid: "0" },
  });
  assert.deepEqual(await candidate, {
    from: sb.id,
    candidate: {
      candidate: "candidate:1 1 udp 1 1.2.3.4 5 typ host",
      sdpMid: "0",
      sdpMLineIndex: null,
      usernameFragment: null,
    },
  });

  // Someone in a different call can't reach them, and malformed signals are dropped.
  const nothing = never(sb, "call:signal");
  sc.emit("call:signal", { to: sb.id, description: { type: "offer", sdp: "v=0" } });
  sa.emit("call:signal", { to: sb.id, description: { type: "evil", sdp: "v=0" } });
  sa.emit("call:signal", { to: sb.id, description: { type: "offer", sdp: "x".repeat(70000) } });
  sa.emit("call:signal", { to: sb.id });
  assert.equal(await nothing, true);
});

test("peers hear when someone leaves, disconnects or changes their media", async () => {
  const [a, b, c] = [await registerUser(app), await registerUser(app), await registerUser(app)];
  const group = (
    await request(app)
      .post("/chats")
      .set(auth(a))
      .send({ chatName: "Team", isGroupChat: true, users: [b._id, c._id] })
  ).body;
  const [sa, sb, sc] = await connected(a, b, c);
  await join(sa, group._id);
  await join(sb, group._id);
  await join(sc, group._id);

  const muted = once(sa, "call:peer-media");
  sb.emit("call:media", { audio: false, video: true, screen: true });
  assert.deepEqual(await muted, { peerId: sb.id, audio: false, video: true, screen: true });

  const left = once(sa, "call:peer-left");
  sb.emit("call:leave");
  assert.deepEqual(await left, { peerId: sb.id });

  const dropped = once(sa, "call:peer-left");
  const scId = sc.id; // cleared once the socket closes
  sc.close();
  assert.deepEqual(await dropped, { peerId: scId });
});

test("a call is capped at the mesh limit", async () => {
  const { MAX_CALL_PARTICIPANTS } = require("../callSignaling");
  const users = [];
  for (let i = 0; i <= MAX_CALL_PARTICIPANTS; i += 1) users.push(await registerUser(app));
  const [admin, ...members] = users;
  const group = (
    await request(app)
      .post("/chats")
      .set(auth(admin))
      .send({ chatName: "Big", isGroupChat: true, users: members.map((m) => m._id) })
  ).body;
  const socketsInCall = await connected(...users);
  const results = [];
  for (const socket of socketsInCall) results.push(await join(socket, group._id));
  assert.equal(results.filter((r) => r.ok).length, MAX_CALL_PARTICIPANTS);
  assert.match(results[MAX_CALL_PARTICIPANTS].error, /full/);
});

test("removing a member from the group takes them out of its call", async () => {
  const [admin, b] = [await registerUser(app), await registerUser(app)];
  const group = (
    await request(app)
      .post("/chats")
      .set(auth(admin))
      .send({ chatName: "Team", isGroupChat: true, users: [b._id] })
  ).body;
  const [sa, sb] = await connected(admin, b);
  await join(sa, group._id);
  await join(sb, group._id);

  const ended = once(sb, "call:ended");
  const left = once(sa, "call:peer-left");
  await request(app)
    .delete(`/chats/removeuser/${group._id}`)
    .set(auth(admin))
    .send({ user: b.username })
    .expect(200);
  assert.deepEqual(await ended, { channel: group._id, reason: "removed" });
  assert.deepEqual(await left, { peerId: sb.id });

  // Their socket can no longer signal into the call.
  const nothing = never(sa, "call:signal");
  sb.emit("call:signal", { to: sa.id, description: { type: "offer", sdp: "v=0" } });
  assert.equal(await nothing, true);
});

test("deleting a group ends its call for everyone", async () => {
  const [admin, b] = [await registerUser(app), await registerUser(app)];
  const group = (
    await request(app)
      .post("/chats")
      .set(auth(admin))
      .send({ chatName: "Team", isGroupChat: true, users: [b._id] })
  ).body;
  const [sa, sb] = await connected(admin, b);
  await join(sa, group._id);
  await join(sb, group._id);

  const endedA = once(sa, "call:ended");
  const endedB = once(sb, "call:ended");
  await request(app).delete(`/chats/${group._id}`).set(auth(admin)).expect(204);
  assert.equal((await endedA).reason, "deleted");
  assert.equal((await endedB).reason, "deleted");
});

test("leaving while a join is still being checked cancels the join", async () => {
  const [a, b] = [await registerUser(app), await registerUser(app)];
  const chat = await directChat(a, b);
  const [sa, sb] = await connected(a, b);
  await join(sa, chat._id);

  // The leave is handled while the join waits on its database lookups.
  const noJoin = never(sa, "call:peer-joined", 500);
  const pending = join(sb, chat._id);
  sb.emit("call:leave");
  assert.equal((await pending).ok, false);
  assert.equal(await noJoin, true);

  // A later join works as usual.
  assert.equal((await join(sb, chat._id)).ok, true);
});

test("leaving the group yourself ends your call with its own reason", async () => {
  const [admin, b] = [await registerUser(app), await registerUser(app)];
  const group = (
    await request(app)
      .post("/chats")
      .set(auth(admin))
      .send({ chatName: "Team", isGroupChat: true, users: [b._id] })
  ).body;
  const [sa, sb] = await connected(admin, b);
  await join(sa, group._id);
  await join(sb, group._id);

  const ended = once(sb, "call:ended");
  await request(app)
    .delete(`/chats/removeuser/${group._id}`)
    .set(auth(b))
    .send({ user: b.username })
    .expect(200);
  assert.deepEqual(await ended, { channel: group._id, reason: "left-group" });
});

test("a removal during a pending join keeps the removed member out", async () => {
  const { registerCallHandlers, removeUserFromCall } = require("../callSignaling");
  // A fake socket whose membership lookup we can hold open.
  const handlers = {};
  let releaseLookup;
  const socket = {
    id: "pending-socket",
    connected: true,
    rooms: new Set(["pending-socket"]),
    data: { user: { id: "u1", username: "u1" } },
    on: (event, fn) => (handlers[event] = fn),
    join: (room) => socket.rooms.add(room),
    to: () => ({ emit: () => {} }),
  };
  const fakeIo = { sockets: { adapter: { rooms: new Map() }, sockets: new Map() } };
  const chatId = "64b7f0c2a1b2c3d4e5f60718";
  registerCallHandlers(fakeIo, socket, {
    memberChat: () => new Promise((resolve) => (releaseLookup = () => resolve({ _id: chatId }))),
    isBlocked: async () => false,
  });

  const ack = new Promise((resolve) => handlers["call:join"]({ chatId }, resolve));
  removeUserFromCall(fakeIo, "u1", chatId); // lands while the lookup is pending
  releaseLookup(); // the lookup read the membership before the removal
  assert.equal((await ack).ok, false);
  assert.equal(socket.rooms.has(`call:${chatId}`), false);
});
