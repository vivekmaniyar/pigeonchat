const express = require("express");
const router = express.Router();
const CallController = require("../Controllers/CallController");
const checkAuth = require("../Middleware/check-auth");

// Get an Agora token for a video call in a chat (?channel=<chatId>)
router.get("/token", checkAuth, CallController.getCallToken);

module.exports = router;
