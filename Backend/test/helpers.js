// Shared setup for the API tests: an in-memory MongoDB and helpers to create
// users. Environment is set before the app modules read it.
process.env.JWT_SECRET = "test-secret";
process.env.AUTH_RATE_LIMIT = process.env.AUTH_RATE_LIMIT || "1000";
process.env.TURN_URLS = "turn:turn.example.com:3478,turns:turn.example.com:443?transport=tcp";
process.env.TURN_SECRET = "test-turn-secret";
process.env.TURN_TTL = "86400";

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { MongoMemoryServer } = require("mongodb-memory-server");
const request = require("supertest");
const User = require("../Models/user");

let mongo;

async function startDb() {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
}

async function stopDb() {
  await mongoose.disconnect();
  await mongo.stop();
}

async function clearDb() {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}

let counter = 0;

// Registers a user through the API and returns the session payload.
async function registerUser(app, overrides = {}) {
  counter += 1;
  const body = {
    name: "Tester",
    username: `user${counter}`,
    password: "password123",
    email: `user${counter}@example.com`,
    ...overrides,
  };
  const res = await request(app).post("/users/register").send(body).expect(201);
  return { ...res.body, password: body.password };
}

async function createAdmin({ username = "admin", password = "adminpass123" } = {}) {
  await new User({
    name: "Admin",
    username,
    email: `${username}@example.com`,
    password: await bcrypt.hash(password, 10),
    isAdmin: true,
  }).save();
  return { username, password };
}

const auth = (user) => ({ Authorization: `Bearer ${user.token}` });

module.exports = { startDb, stopDb, clearDb, registerUser, createAdmin, auth };
