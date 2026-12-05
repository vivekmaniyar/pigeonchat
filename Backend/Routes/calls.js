const express = require("express");
const router = express.Router();
const CallController = require("../Controllers/CallController");
const checkAuth = require("../Middleware/check-auth");

// STUN/TURN servers for a WebRTC call in a chat (?channel=<chatId>)
router.get("/ice-servers", checkAuth, CallController.getIceServers);

module.exports = router;
