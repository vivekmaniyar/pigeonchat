const jsonwebtoken = require("jsonwebtoken");
const config = require("../config");
const User = require("../Models/user");
const { handleError } = require("../Controllers/http");

// Protects the server-rendered admin pages. The admin JWT lives in an
// httpOnly cookie; it must verify, carry isAdmin, and the account must still
// be an unblocked admin.
module.exports = async function requireAdmin(req, res, next) {
  const token = req.cookies && req.cookies.token;
  if (!token) return res.redirect("/adminlogin");

  const signOut = () => {
    res.clearCookie("token");
    res.redirect("/adminlogin");
  };

  let decoded;
  try {
    decoded = jsonwebtoken.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
  } catch {
    return signOut();
  }
  if (!decoded.isAdmin) return signOut();

  let admin;
  try {
    admin = await User.findById(decoded.userId).select("isAdmin isBlocked").exec();
  } catch (err) {
    // A database error is not a reason to end the admin's session.
    return handleError(res, err);
  }
  if (!admin || !admin.isAdmin || admin.isBlocked) return signOut();

  req.admin = { id: String(admin._id) };
  next();
};
