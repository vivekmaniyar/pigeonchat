const jsonwebtoken = require("jsonwebtoken");
const config = require("../config");
const User = require("../Models/user");

// Protects the server-rendered admin pages. The admin JWT lives in an
// httpOnly cookie; it must verify, carry isAdmin, and the account must still
// be an unblocked admin.
module.exports = async function requireAdmin(req, res, next) {
  const token = req.cookies && req.cookies.token;
  if (!token) return res.redirect("/adminlogin");

  try {
    const decoded = jsonwebtoken.verify(token, config.jwtSecret);
    if (!decoded.isAdmin) throw new Error("not an admin token");

    const admin = await User.findById(decoded.userId).select("isAdmin isBlocked").exec();
    if (!admin || !admin.isAdmin || admin.isBlocked) throw new Error("not an admin");

    req.admin = { id: String(admin._id) };
    next();
  } catch {
    res.clearCookie("token");
    res.redirect("/adminlogin");
  }
};
