const { RtcTokenBuilder, RtcRole } = require("agora-token");
const config = require("../config");
const Chat = require("../Models/chat");
const { sendError, handleError, isId, isMember } = require("./http");

const TOKEN_TTL_SECONDS = 3600;

// Issues an Agora RTC token for a call in a chat the user belongs to. The
// channel name is the chat id. The app certificate never leaves the server.
module.exports.getCallToken = async function (req, res) {
  const channel = req.query.channel;
  if (!isId(channel)) return sendError(res, 400, "Bad request", "Invalid channel");

  const appId = config.agoraAppId;
  const appCertificate = config.agoraAppCertificate;
  if (!appId || !appCertificate) {
    return sendError(res, 503, "Unavailable", "Video calls are not configured");
  }

  try {
    const chat = await Chat.findById(channel).exec();
    if (!chat) return sendError(res, 404, "Not Found", "Chat not found");
    if (!isMember(chat, req.user.id)) {
      return sendError(res, 403, "Forbidden", "You are not a member of this chat");
    }

    const channelName = String(chat._id); // canonical spelling of the id
    const uid = 0; // let Agora assign the uid
    const token = RtcTokenBuilder.buildTokenWithUid(
      appId,
      appCertificate,
      channelName,
      uid,
      RtcRole.PUBLISHER,
      TOKEN_TTL_SECONDS,
      TOKEN_TTL_SECONDS,
    );
    res.status(200).json({ appId, channel: channelName, uid, token, expiresIn: TOKEN_TTL_SECONDS });
  } catch (err) {
    handleError(res, err);
  }
};
