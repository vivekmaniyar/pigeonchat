const crypto = require("crypto");
const config = require("../config");
const Chat = require("../Models/chat");
const { sendError, handleError, isId, isMember } = require("./http");

// Short-lived TURN credentials in the format coturn expects with
// `use-auth-secret`: the username is "<expiry unix time>:<user id>" and the
// password is base64(HMAC-SHA1(shared secret, username)). The TURN server
// checks the signature and the expiry, so no per-user state is needed.
function turnCredentials(userId, secret, ttlSeconds) {
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const username = `${expiresAt}:${userId}`;
  const credential = crypto.createHmac("sha1", secret).update(username).digest("base64");
  return { username, credential };
}

// ICE servers for a WebRTC call in a chat the user belongs to. The channel is
// the chat id. STUN is always included; TURN (for peers whose networks block
// direct connections) only when TURN_URLS and TURN_SECRET are set. The TURN
// secret never leaves the server.
module.exports.getIceServers = async function (req, res) {
  const channel = req.query.channel;
  if (!isId(channel)) return sendError(res, 400, "Bad request", "Invalid channel");

  try {
    const chat = await Chat.findById(channel).exec();
    if (!chat) return sendError(res, 404, "Not Found", "Chat not found");
    if (!isMember(chat, req.user.id)) {
      return sendError(res, 403, "Forbidden", "You are not a member of this chat");
    }

    const iceServers = [];
    const stunUrls = config.stunUrls;
    if (stunUrls.length) iceServers.push({ urls: stunUrls });

    const turnUrls = config.turnUrls;
    const turnSecret = config.turnSecret;
    let expiresIn = null;
    if (turnUrls.length && turnSecret) {
      expiresIn = config.turnTtl;
      iceServers.push({ urls: turnUrls, ...turnCredentials(req.user.id, turnSecret, expiresIn) });
    }

    // Canonical spelling of the id, so every member meets in the same call.
    res.status(200).json({ channel: String(chat._id), iceServers, expiresIn });
  } catch (err) {
    handleError(res, err);
  }
};

module.exports.turnCredentials = turnCredentials;
