const jsonwebtoken = require("jsonwebtoken");
const config = require("../config");
const User = require("../Models/user");
const { sendError, handleError } = require("../Controllers/http");

// Verifies the Bearer token, then checks the user still exists and is not
// blocked, so blocking takes effect immediately rather than at token expiry.
module.exports = async function checkAuth(req, res, next) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    return sendError(res, 401, "Unauthorized", "No token provided");
  }

  let decoded;
  try {
    decoded = jsonwebtoken.verify(token, config.jwtSecret);
  } catch {
    return sendError(res, 401, "Unauthorized", "Invalid token");
  }

  try {
    const user = await User.findById(decoded.userId).select("username isBlocked").exec();
    if (!user) return sendError(res, 401, "Unauthorized", "Invalid token");
    if (user.isBlocked) return sendError(res, 403, "Forbidden", "User is blocked");

    req.user = { id: String(user._id), username: user.username };
    next();
  } catch (err) {
    handleError(res, err);
  }
};
