const { test, before, after, beforeEach, describe } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const helpers = require("./helpers");
const request = require("supertest");
const { createApp } = require("../createApp");
const User = require("../Models/user");
const Chat = require("../Models/chat");

const { registerUser, createAdmin, auth } = helpers;
const app = createApp({ logRequests: false });

before(helpers.startDb);
after(helpers.stopDb);
beforeEach(helpers.clearDb);

async function makeGroup(admin, members, chatName = "Team") {
  const res = await request(app)
    .post("/chats")
    .set(auth(admin))
    .send({ chatName, isGroupChat: true, users: members.map((m) => m._id) })
    .expect(201);
  return res.body;
}

describe("users", () => {
  test("register returns a token and never the password hash", async () => {
    const res = await request(app)
      .post("/users/register")
      .send({ name: "Alice", username: "alice", password: "password123", email: "a@example.com" })
      .expect(201);
    assert.ok(res.body.token);
    assert.equal(res.body.password, undefined);
  });

  test("login gives the same 401 for unknown user and wrong password", async () => {
    const user = await registerUser(app);
    const unknown = await request(app)
      .post("/users/login")
      .send({ username: "nobody", password: "whatever1" })
      .expect(401);
    const wrong = await request(app)
      .post("/users/login")
      .send({ username: user.username, password: "wrongpass1" })
      .expect(401);
    assert.deepEqual(unknown.body, wrong.body);
  });

  test("a blocked user's existing token stops working", async () => {
    const user = await registerUser(app);
    await User.updateOne({ username: user.username }, { isBlocked: true });
    await request(app).get("/chats").set(auth(user)).expect(403);
  });

  test("search treats input literally instead of as a regex", async () => {
    const user = await registerUser(app);
    await registerUser(app, { name: "Bob" });
    await request(app).get("/users").query({ search: "(a+)+$" }).set(auth(user)).expect(200, []);
    const res = await request(app)
      .get("/users")
      .query({ search: "bob" })
      .set(auth(user))
      .expect(200);
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].password, undefined);
  });

  test("requests without a valid token are rejected", async () => {
    await request(app).get("/chats").expect(401);
    await request(app).get("/chats").set("Authorization", "Bearer nope").expect(401);
  });
});

describe("auth header and search", () => {
  test("the Bearer scheme is case-insensitive and allows extra spaces", async () => {
    const user = await registerUser(app);
    await request(app).get("/chats").set("Authorization", `bearer  ${user.token}`).expect(200);
    await request(app).get("/chats").set("Authorization", `Basic ${user.token}`).expect(401);
  });

  test("a blocked user's 403 carries a code the client can sign out on", async () => {
    const user = await registerUser(app);
    await User.updateOne({ username: user.username }, { isBlocked: true });
    const res = await request(app).get("/chats").set(auth(user)).expect(403);
    assert.equal(res.body.code, "ACCOUNT_BLOCKED");
  });

  test("an exact username match is listed first, even with many partial matches", async () => {
    const me = await registerUser(app);
    await User.insertMany(
      Array.from({ length: 25 }, (_, i) => ({
        name: "Partial",
        username: `ada${i}x`,
        email: `ada${i}@example.com`,
        password: "x",
      })),
    );
    await registerUser(app, { username: "ada", email: "ada@example.com" });
    const res = await request(app).get("/users").query({ search: "ADA" }).set(auth(me)).expect(200);
    assert.equal(res.body.length, 20);
    assert.equal(res.body[0].username, "ada");
  });
});

describe("private chats", () => {
  test("getchat creates a new chat, then returns the same one", async () => {
    const a = await registerUser(app);
    const b = await registerUser(app);
    const first = await request(app)
      .post("/chats/getchat")
      .set(auth(a))
      .send({ user: b._id })
      .expect(201);
    const second = await request(app)
      .post("/chats/getchat")
      .set(auth(b))
      .send({ user: a._id })
      .expect(200);
    assert.equal(first.body._id, second.body._id);
    assert.equal(first.body.users.length, 2);
  });

  test("non-members cannot read or post messages", async () => {
    const [a, b, outsider] = [
      await registerUser(app),
      await registerUser(app),
      await registerUser(app),
    ];
    const chat = (await request(app).post("/chats/getchat").set(auth(a)).send({ user: b._id }))
      .body;

    await request(app)
      .post("/messages")
      .set(auth(a))
      .send({ chatId: chat._id, message: "hi" })
      .expect(201);
    await request(app).get(`/messages/${chat._id}`).set(auth(outsider)).expect(403);
    await request(app)
      .post("/messages")
      .set(auth(outsider))
      .send({ chatId: chat._id, message: "spoof" })
      .expect(403);

    const res = await request(app).get(`/messages/${chat._id}`).set(auth(b)).expect(200);
    assert.deepEqual(
      res.body.map((m) => m.message),
      ["hi"],
    );
  });

  test("invalid ids return 400 instead of 500", async () => {
    const a = await registerUser(app);
    await request(app).get("/messages/not-an-id").set(auth(a)).expect(400);
    await request(app).post("/chats/getchat").set(auth(a)).send({ user: "nope" }).expect(400);
  });
});

describe("group chats", () => {
  test("only members can rename a group", async () => {
    const [admin, member, outsider] = [
      await registerUser(app),
      await registerUser(app),
      await registerUser(app),
    ];
    const group = await makeGroup(admin, [member]);
    await request(app)
      .put(`/chats/${group._id}`)
      .set(auth(outsider))
      .send({ chatName: "x" })
      .expect(403);
    const res = await request(app)
      .put(`/chats/${group._id}`)
      .set(auth(member))
      .send({ chatName: "New" })
      .expect(200);
    assert.equal(res.body.chatName, "New");
  });

  test("removing a user removes that user, not the last one", async () => {
    const [admin, m1, m2] = [
      await registerUser(app),
      await registerUser(app),
      await registerUser(app),
    ];
    const group = await makeGroup(admin, [m1, m2]);
    const res = await request(app)
      .delete(`/chats/removeuser/${group._id}`)
      .set(auth(admin))
      .send({ user: m1.username })
      .expect(200);
    const usernames = res.body.users.map((u) => u.username).toSorted();
    assert.deepEqual(usernames, [admin.username, m2.username].toSorted());
  });

  test("members can leave, but only the admin removes others", async () => {
    const [admin, m1, m2] = [
      await registerUser(app),
      await registerUser(app),
      await registerUser(app),
    ];
    const group = await makeGroup(admin, [m1, m2]);
    await request(app)
      .delete(`/chats/removeuser/${group._id}`)
      .set(auth(m1))
      .send({ user: m2.username })
      .expect(403);
    await request(app)
      .delete(`/chats/removeuser/${group._id}`)
      .set(auth(m1))
      .send({ user: m1.username })
      .expect(200);
  });

  test("when the admin leaves, another member becomes admin", async () => {
    const [admin, m1] = [await registerUser(app), await registerUser(app)];
    const group = await makeGroup(admin, [m1]);
    const res = await request(app)
      .delete(`/chats/removeuser/${group._id}`)
      .set(auth(admin))
      .send({ user: admin.username })
      .expect(200);
    assert.equal(res.body.groupadmin.username, m1.username);
  });

  test("adding users is admin-only and does not duplicate members", async () => {
    const [admin, m1, m2] = [
      await registerUser(app),
      await registerUser(app),
      await registerUser(app),
    ];
    const group = await makeGroup(admin, [m1]);
    await request(app)
      .post(`/chats/${group._id}`)
      .set(auth(m1))
      .send({ users: [m2.username] })
      .expect(403);
    await request(app)
      .post(`/chats/${group._id}`)
      .set(auth(admin))
      .send({ users: [m2.username, m1.username] })
      .expect(200);
    const chat = await Chat.findById(group._id);
    assert.equal(chat.users.length, 3);
  });

  test("the admin and a member leaving at once leave a valid group", async () => {
    const [admin, b, c] = [
      await registerUser(app),
      await registerUser(app),
      await registerUser(app),
    ];
    const group = await makeGroup(admin, [b, c]);
    const leave = (user) =>
      request(app)
        .delete(`/chats/removeuser/${group._id}`)
        .set(auth(user))
        .send({ user: user.username });
    const results = await Promise.all([leave(admin), leave(b)]);
    results.forEach((r) => assert.equal(r.status, 200));

    const stored = await Chat.findById(group._id).lean();
    assert.deepEqual(stored.users.map(String), [c._id]);
    assert.equal(String(stored.groupadmin), c._id);
  });

  test("the last two members leaving at once delete the group", async () => {
    const [admin, b] = [await registerUser(app), await registerUser(app)];
    const group = await makeGroup(admin, [b]);
    const leave = (user) =>
      request(app)
        .delete(`/chats/removeuser/${group._id}`)
        .set(auth(user))
        .send({ user: user.username });
    const statuses = (await Promise.all([leave(admin), leave(b)])).map((r) => r.status).sort();
    assert.deepEqual(statuses, [200, 204]);
    assert.equal(await Chat.findById(group._id), null);
  });

  test("deleting a group as a non-admin gets 403 instead of hanging", async () => {
    const [admin, m1] = [await registerUser(app), await registerUser(app)];
    const group = await makeGroup(admin, [m1]);
    await request(app).delete(`/chats/${group._id}`).set(auth(m1)).expect(403);
    await request(app).delete(`/chats/${group._id}`).set(auth(admin)).expect(204);
    assert.equal(await Chat.countDocuments(), 0);
  });
});

describe("video call ICE servers", () => {
  test("members get STUN and short-lived TURN credentials; others are refused", async () => {
    const [a, b, outsider] = [
      await registerUser(app),
      await registerUser(app),
      await registerUser(app),
    ];
    const chat = (await request(app).post("/chats/getchat").set(auth(a)).send({ user: b._id }))
      .body;
    const issuedAt = Math.floor(Date.now() / 1000);
    const res = await request(app)
      .get("/calls/ice-servers")
      .query({ channel: chat._id })
      .set(auth(a))
      .expect(200);
    assert.equal(res.body.channel, chat._id);
    assert.equal(res.body.expiresIn, 86400);

    const [stun, turn] = res.body.iceServers;
    assert.ok(stun.urls.every((url) => url.startsWith("stun:")));
    assert.deepEqual(turn.urls, [
      "turn:turn.example.com:3478",
      "turns:turn.example.com:443?transport=tcp",
    ]);
    // coturn use-auth-secret format: "<expiry>:<user>" signed with the secret.
    const [expiry, user] = turn.username.split(":");
    assert.equal(user, a._id);
    assert.ok(Number(expiry) >= issuedAt + 86400 && Number(expiry) <= issuedAt + 86400 + 5);
    const expected = crypto
      .createHmac("sha1", "test-turn-secret")
      .update(turn.username)
      .digest("base64");
    assert.equal(turn.credential, expected);
    assert.ok(!JSON.stringify(res.body).includes("test-turn-secret"));

    // Any spelling of the id gets the canonical channel, so everyone meets in one call.
    const upper = await request(app)
      .get("/calls/ice-servers")
      .query({ channel: chat._id.toUpperCase() })
      .set(auth(a))
      .expect(200);
    assert.equal(upper.body.channel, chat._id);
    await request(app)
      .get("/calls/ice-servers")
      .query({ channel: chat._id })
      .set(auth(outsider))
      .expect(403);
    await request(app)
      .get("/calls/ice-servers")
      .query({ channel: "nope" })
      .set(auth(a))
      .expect(400);
    await request(app).get("/calls/ice-servers").query({ channel: chat._id }).expect(401);
  });

  test("without TURN configured only STUN is returned", async (t) => {
    const saved = { urls: process.env.TURN_URLS, secret: process.env.TURN_SECRET };
    t.after(() => {
      process.env.TURN_URLS = saved.urls;
      process.env.TURN_SECRET = saved.secret;
    });
    delete process.env.TURN_URLS;
    delete process.env.TURN_SECRET;

    const [a, b] = [await registerUser(app), await registerUser(app)];
    const chat = (await request(app).post("/chats/getchat").set(auth(a)).send({ user: b._id }))
      .body;
    const res = await request(app)
      .get("/calls/ice-servers")
      .query({ channel: chat._id })
      .set(auth(a))
      .expect(200);
    assert.equal(res.body.iceServers.length, 1);
    assert.equal(res.body.iceServers[0].username, undefined);
    assert.equal(res.body.expiresIn, null);
  });
});

describe("admin pages", () => {
  test("the user list rejects a forged cookie", async () => {
    const res = await request(app).get("/userlist").set("Cookie", "token=anything").expect(302);
    assert.equal(res.headers.location, "/adminlogin");
  });

  test("admin login with an unknown user returns 401 without crashing", async () => {
    await request(app).post("/adminlogin").send({ username: "ghost", password: "x" }).expect(401);
  });

  test("a regular user cannot log in as admin", async () => {
    const user = await registerUser(app);
    await request(app)
      .post("/adminlogin")
      .send({ username: user.username, password: user.password })
      .expect(401);
  });

  test("an admin can view users and block one", async () => {
    const admin = await createAdmin();
    const user = await registerUser(app);
    const agent = request.agent(app);
    await agent.post("/adminlogin").type("form").send(admin).expect(302);
    const page = await agent.get("/userlist").expect(200);
    assert.match(page.text, new RegExp(user.username));
    await agent.post("/blockuser").type("form").send({ username: user.username }).expect(302);
    assert.equal((await User.findOne({ username: user.username })).isBlocked, true);
  });
});

describe("rate limiting", () => {
  test("login is limited per IP", async () => {
    const previous = process.env.AUTH_RATE_LIMIT;
    process.env.AUTH_RATE_LIMIT = "2";
    const limited = createApp({ logRequests: false });
    if (previous === undefined) delete process.env.AUTH_RATE_LIMIT;
    else process.env.AUTH_RATE_LIMIT = previous;

    const attempt = () =>
      request(limited).post("/users/login").send({ username: "x", password: "y" });
    assert.equal((await attempt()).status, 401);
    assert.equal((await attempt()).status, 401);
    assert.equal((await attempt()).status, 429);
  });
});
