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
