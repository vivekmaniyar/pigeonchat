const jsonwebtoken = require("jsonwebtoken");
const config = require("../config");
const User = require("../Models/user");
const { sendError, handleError } = require("../Controllers/http");

// Verifies the Bearer token, then checks the user still exists and is not
// blocked, so blocking takes effect immediately rather than at token expiry.
module.exports = async function checkAuth(req, res, next) {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization || "");
  const token = match && match[1];
  if (!token) {
    return sendError(res, 401, "Unauthorized", "No token provided");
  }

  let decoded;
  try {
    decoded = jsonwebtoken.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
  } catch {
    return sendError(res, 401, "Unauthorized", "Invalid token");
  }

  try {
    const user = await User.findById(decoded.userId).select("username isBlocked").exec();
    if (!user) return sendError(res, 401, "Unauthorized", "Invalid token");
    // The client signs out on this code; other 403s are plain permission errors.
    if (user.isBlocked) {
      return res
        .status(403)
        .json({ name: "Forbidden", message: "User is blocked", code: "ACCOUNT_BLOCKED" });
    }

    req.user = { id: String(user._id), username: user.username };
    next();
  } catch (err) {
    handleError(res, err);
  }
};
