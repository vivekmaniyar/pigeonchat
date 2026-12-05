// Entry point: connects to MongoDB, starts the HTTP server and socket.io.
const mongoose = require("mongoose");
const config = require("./config");
const { createApp, corsOrigin } = require("./createApp");
const { attachSocket } = require("./socket");

function fail(message) {
  console.error(message);
  process.exit(1);
}

for (const name of ["MONGO_URL", "JWT_SECRET"]) {
  if (!(process.env[name] || "").trim()) {
    fail(`Missing required environment variable ${name} (see .env.example)`);
  }
}
if (config.jwtSecretIsPlaceholder) {
  fail("JWT_SECRET is still a placeholder value; set a long random secret.");
}
// Read the numeric settings now so a typo stops startup with a clear error.
try {
  void [config.port, config.trustProxy, config.authRateLimit, config.turnTtl];
} catch (err) {
  fail(err.message);
}
if (!config.corsOrigins.length) {
  console.warn("CORS_ORIGIN is not set: the API accepts requests from any origin.");
}
if (Boolean(config.turnUrls.length) !== Boolean(config.turnSecret)) {
  fail("Set both TURN_URLS and TURN_SECRET, or neither.");
}
if (!config.turnUrls.length) {
  console.warn(
    "TURN_URLS / TURN_SECRET not set: video calls use STUN only and fail between some networks.",
  );
}

mongoose
  .connect(config.mongoUrl)
  .then(() => console.log("Successfully connected to MongoDB"))
  .catch((err) => {
    console.error("Not connected to the database: " + err.message);
    process.exit(1);
  });

const app = createApp();
const server = app.listen(config.port, function () {
  console.log("Listening on port " + server.address().port);
});

app.set("io", attachSocket(server, { corsOrigin: corsOrigin() }));
