const mongoose = require("mongoose");

const USER_FIELDS = "name username profileimage email";

function sendError(res, status, name, message) {
  return res.status(status).json({ name, message });
}

// Log unexpected errors server-side; don't leak internals to clients.
function handleError(res, err) {
  console.error(err);
  return sendError(res, 500, "Server error", "Something went wrong");
}

const isId = (value) => typeof value === "string" && mongoose.isValidObjectId(value);

const sameId = (a, b) => String(a && a._id ? a._id : a) === String(b && b._id ? b._id : b);

const isMember = (chat, userId) => chat.users.some((u) => sameId(u, userId));

module.exports = { USER_FIELDS, sendError, handleError, isId, sameId, isMember };
