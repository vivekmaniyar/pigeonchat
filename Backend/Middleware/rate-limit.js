const { rateLimit } = require("express-rate-limit");
const config = require("../config");

// Limits password guessing on login, registration and admin login.
module.exports.authLimiter = () =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.authRateLimit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { name: "Too many requests", message: "Too many attempts, try again later" },
  });
