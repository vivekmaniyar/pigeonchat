const Message = require("../Models/message");
const Chat = require("../Models/chat");
const { USER_FIELDS, sendError, handleError, isId, sameId, isMember } = require("./http");

const MAX_MESSAGE_LENGTH = 5000;

// Loads a chat the current user belongs to, or sends 400/403/404.
async function loadChatForMember(chatId, req, res) {
  if (!isId(chatId)) {
    sendError(res, 400, "Bad request", "Invalid chat id");
    return null;
  }
  const chat = await Chat.findById(chatId).exec();
  if (!chat) {
    sendError(res, 404, "Not Found", "Chat not found");
    return null;
  }
  if (!isMember(chat, req.user.id)) {
    sendError(res, 403, "Forbidden", "You are not a member of this chat");
    return null;
  }
  return chat;
}

async function populateMessage(message) {
  await message.populate("sender", USER_FIELDS);
  await message.populate("readby", USER_FIELDS);
  await message.populate("chat", "chatName users groupadmin isGroupChat");
  await message.chat.populate("users groupadmin", USER_FIELDS);
  return message;
}

module.exports.createMessage = async function (req, res) {
  const text = typeof req.body.message === "string" ? req.body.message.trim() : "";
  if (!text) return sendError(res, 400, "Bad request", "Message can't be empty");
  if (text.length > MAX_MESSAGE_LENGTH) {
    return sendError(res, 400, "Bad request", "Message is too long");
  }

  try {
    const chat = await loadChatForMember(req.body.chatId, req, res);
    if (!chat) return;

    const message = await new Message({
      message: text,
      sender: req.user.id,
      chat: chat._id,
    }).save();
    await Chat.findByIdAndUpdate(chat._id, { latestmessage: message._id }).exec();
    await populateMessage(message);

    // Deliver in real time from the server, so clients can't forge messages
    // by relaying them over the socket themselves.
    const io = req.app.get("io");
    if (io) {
      message.chat.users
        .filter((u) => !sameId(u, req.user.id))
        .forEach((u) => io.to(String(u._id)).emit("message recieved", message));
    }

    res.status(201).json(message);
  } catch (err) {
    handleError(res, err);
  }
};

module.exports.getMessages = async function (req, res) {
  try {
    const chat = await loadChatForMember(req.params.chatId, req, res);
    if (!chat) return;

    const messages = await Message.find({ chat: chat._id })
      .select("_id message sender chat readby createdAt")
      .populate("sender", USER_FIELDS)
      .populate("readby", "name username")
      .populate("chat", "chatName users groupadmin isGroupChat")
      .sort({ createdAt: 1 })
      .exec();
    res.status(200).json(messages);
  } catch (err) {
    handleError(res, err);
  }
};

module.exports.updateReadBy = async function (req, res) {
  if (!isId(req.params.messageId)) return sendError(res, 400, "Bad request", "Invalid message id");

  try {
    const message = await Message.findById(req.params.messageId).exec();
    if (!message) return sendError(res, 404, "Not Found", "Message not found");

    const chat = await loadChatForMember(String(message.chat), req, res);
    if (!chat) return;

    const updated = await Message.findByIdAndUpdate(
      message._id,
      { $addToSet: { readby: req.user.id } },
      { new: true },
    ).exec();
    res.status(200).json(await populateMessage(updated));
  } catch (err) {
    handleError(res, err);
  }
};
