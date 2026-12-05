const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { validationResult } = require("express-validator");
const config = require("../config");
const User = require("../Models/user");
const { sendError, handleError } = require("./http");

const TOKEN_TTL = "12h";
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const WRONG_DETAILS = "Either username or password is wrong";

function signUserToken(user, extraClaims = {}) {
  return jwt.sign({ userId: user._id, username: user.username, ...extraClaims }, config.jwtSecret, {
    algorithm: "HS256",
    expiresIn: TOKEN_TTL,
  });
}

// Shape returned to the frontend after login or registration. Never includes
// the password hash.
function sessionPayload(user) {
  return {
    _id: user._id,
    name: user.name,
    username: user.username,
    email: user.email,
    profileimage: user.profileimage,
    token: signUserToken(user),
  };
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

module.exports.register = async function (req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const error = errors.array().map((element) => ({
      name: "Validation error",
      message: element.msg.message,
    }));
    return res.status(422).json(error.length === 1 ? error[0] : error);
  }

  try {
    const existing = await User.findOne({ username: req.body.username }).exec();
    if (existing) {
      return sendError(res, 400, "Already exists", "User with this username already exists");
    }

    const user = await new User({
      _id: new mongoose.Types.ObjectId(),
      name: req.body.name,
      username: req.body.username,
      password: await bcrypt.hash(req.body.password, 10),
      email: req.body.email,
      profileimage: req.body.profileimage || undefined,
    }).save();

    res.status(201).json({ message: "User registered", ...sessionPayload(user) });
  } catch (err) {
    handleError(res, err);
  }
};

module.exports.login = async function (req, res) {
  const { username, password } = req.body;
  if (typeof username !== "string" || typeof password !== "string" || !username || !password) {
    return sendError(res, 422, "Missing details", "Username or password is missing");
  }

  try {
    const user = await User.findOne({ username }).exec();
    // Same response for unknown user and wrong password, so the endpoint
    // doesn't reveal which usernames exist.
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return sendError(res, 401, "Wrong details", WRONG_DETAILS);
    }
    if (user.isBlocked) {
      return sendError(res, 403, "Forbidden", "User is blocked");
    }

    res.status(200).json(sessionPayload(user));
  } catch (err) {
    handleError(res, err);
  }
};

module.exports.searchUser = async function (req, res) {
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  if (!search) return res.status(200).json([]);

  // Escape user input so it is matched literally (prevents ReDoS and regex
  // injection).
  const escaped = escapeRegex(search.slice(0, 100));
  const regex = new RegExp(escaped, "i");
  const fields = "_id name username email profileimage";
  const LIMIT = 20;

  try {
    // An exact username match comes first, so it is never cut off by the limit.
    const exact = await User.find({
      _id: { $ne: req.user.id },
      username: new RegExp(`^${escaped}$`, "i"),
    })
      .select(fields)
      .limit(LIMIT)
      .exec();
    if (exact.length >= LIMIT) return res.status(200).json(exact);
    const others = await User.find({
      _id: { $nin: [req.user.id, ...exact.map((u) => u._id)] },
      $or: [{ username: regex }, { name: regex }],
    })
      .select(fields)
      .limit(LIMIT - exact.length)
      .exec();
    res.status(200).json([...exact, ...others]);
  } catch (err) {
    handleError(res, err);
  }
};

module.exports.adminloginpage = function (req, res) {
  res.render("adminlogin");
};

module.exports.adminlogin = async function (req, res) {
  const { username, password } = req.body;
  if (typeof username !== "string" || typeof password !== "string" || !username || !password) {
    return sendError(res, 400, "Missing details", "Username or password is missing");
  }

  try {
    const user = await User.findOne({ username }).exec();
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return sendError(res, 401, "Wrong details", WRONG_DETAILS);
    }
    if (!user.isAdmin || user.isBlocked) {
      return sendError(res, 401, "Unauthorized", "You are not authorized to access this page");
    }

    res.cookie("token", signUserToken(user, { isAdmin: true }), {
      maxAge: TOKEN_TTL_MS,
      httpOnly: true,
      sameSite: "strict",
      secure: req.secure,
    });
    res.redirect("/userlist");
  } catch (err) {
    handleError(res, err);
  }
};

module.exports.adminlogout = function (req, res) {
  res.clearCookie("token");
  res.redirect("/adminlogin");
};

// Behind requireAdmin.
module.exports.listusers = async function (req, res) {
  try {
    const users = await User.find({ isAdmin: false })
      .select("_id name username email profileimage isAdmin isBlocked")
      .exec();
    res.render("userlist", { users });
  } catch (err) {
    handleError(res, err);
  }
};

// Behind requireAdmin. Toggles the block flag.
module.exports.blockuser = async function (req, res) {
  const { username } = req.body;
  if (typeof username !== "string" || !username) {
    return sendError(res, 400, "Missing details", "username is missing");
  }

  try {
    const user = await User.findOne({ username, isAdmin: false }).exec();
    if (!user) return sendError(res, 404, "Not Found", "User not found");

    user.isBlocked = !user.isBlocked;
    await user.save();
    // Blocking also ends live access: open sockets would otherwise keep
    // receiving messages and sending events until they reconnected.
    const io = req.app.get("io");
    if (user.isBlocked && io) io.in(String(user._id)).disconnectSockets(true);
    res.redirect("/userlist");
  } catch (err) {
    handleError(res, err);
  }
};
