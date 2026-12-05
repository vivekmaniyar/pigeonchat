const mongoose = require("mongoose");
const Chat = require("../Models/chat");
const User = require("../Models/user");
const Message = require("../Models/message");
const { USER_FIELDS, sendError, handleError, isId, sameId, isMember } = require("./http");
const { removeUserFromCall, endCall } = require("../callSignaling");

const populateChat = (query) =>
  query
    .populate("users", USER_FIELDS)
    .populate("groupadmin", USER_FIELDS)
    .populate("latestmessage", "message sender createdAt");

const findChat = (chatId) => populateChat(Chat.findById(chatId)).exec();

// Loads a group chat for an operation by a member. Sends the error response
// and returns null when the chat is missing, not a group, or the user is not a
// member.
async function loadGroupForMember(req, res) {
  if (!isId(req.params.chatId)) {
    sendError(res, 400, "Bad request", "Invalid chat id");
    return null;
  }
  const chat = await findChat(req.params.chatId);
  if (!chat) {
    sendError(res, 404, "Not Found", "Chat not found");
    return null;
  }
  if (!chat.isGroupChat) {
    sendError(res, 403, "Not allowed", "This operation is only allowed on group chats");
    return null;
  }
  if (!isMember(chat, req.user.id)) {
    sendError(res, 403, "Forbidden", "You are not a member of this chat");
    return null;
  }
  return chat;
}

async function findOrCreateDirectChat(userId, otherUser) {
  const existing = await populateChat(
    Chat.findOne({
      isGroupChat: false,
      users: { $all: [userId, otherUser._id], $size: 2 },
    }),
  ).exec();
  if (existing) return { chat: existing, created: false };

  const chat = await new Chat({
    _id: new mongoose.Types.ObjectId(),
    chatName: otherUser.username,
    isGroupChat: false,
    users: [userId, otherUser._id],
    groupadmin: null,
  }).save();
  return { chat: await findChat(chat._id), created: true };
}

module.exports.createChat = async function (req, res) {
  const { chatName } = req.body;
  const isGroupChat = Boolean(req.body.isGroupChat);
  const requested = Array.isArray(req.body.users) ? req.body.users : [];

  if (!requested.every(isId)) {
    return sendError(res, 400, "Bad request", "users must be a list of user ids");
  }
  const others = [...new Set(requested.map(String))].filter((id) => id !== req.user.id);

  try {
    const found = await User.find({ _id: { $in: others } }).exec();
    if (found.length !== others.length) {
      return sendError(res, 404, "Not Found", "One or more users were not found");
    }

    if (!isGroupChat) {
      if (found.length !== 1) {
        return sendError(res, 400, "Bad request", "A private chat needs exactly one other user");
      }
      const { chat, created } = await findOrCreateDirectChat(req.user.id, found[0]);
      return res.status(created ? 201 : 200).json(chat);
    }

    if (typeof chatName !== "string" || !chatName.trim()) {
      return sendError(res, 400, "Bad request", "A group chat needs a name");
    }
    if (found.length < 1) {
      return sendError(res, 400, "Bad request", "Add at least one other user to the group");
    }

    const chat = await new Chat({
      _id: new mongoose.Types.ObjectId(),
      chatName: chatName.trim(),
      isGroupChat: true,
      users: [req.user.id, ...others],
      groupadmin: req.user.id,
    }).save();
    res.status(201).json(await findChat(chat._id));
  } catch (err) {
    handleError(res, err);
  }
};

module.exports.getChats = async function (req, res) {
  try {
    const chats = await populateChat(Chat.find({ users: req.user.id }))
      .sort({ updatedAt: -1 })
      .exec();
    res.status(200).json(chats);
  } catch (err) {
    handleError(res, err);
  }
};

// Opens the private chat with another user, creating it if needed.
module.exports.getChat = async function (req, res) {
  const otherId = req.body.user;
  if (!isId(otherId)) return sendError(res, 400, "Bad request", "Invalid user id");
  if (otherId === req.user.id) {
    return sendError(res, 400, "Bad request", "You can't start a chat with yourself");
  }

  try {
    const other = await User.findById(otherId).exec();
    if (!other) return sendError(res, 404, "Not Found", "User not found");

    const { chat, created } = await findOrCreateDirectChat(req.user.id, other);
    res.status(created ? 201 : 200).json(chat);
  } catch (err) {
    handleError(res, err);
  }
};

// Rename a group. Any member may rename.
module.exports.updateChat = async function (req, res) {
  const { chatName } = req.body;
  if (typeof chatName !== "string" || !chatName.trim()) {
    return sendError(res, 400, "Bad request", "A group chat needs a name");
  }

  try {
    const chat = await loadGroupForMember(req, res);
    if (!chat) return;

    chat.chatName = chatName.trim();
    await chat.save();
    res.status(200).json(chat);
  } catch (err) {
    handleError(res, err);
  }
};

// Delete a group and its messages. Admin only.
module.exports.deleteChat = async function (req, res) {
  try {
    const chat = await loadGroupForMember(req, res);
    if (!chat) return;
    if (!sameId(chat.groupadmin, req.user.id)) {
      return sendError(res, 403, "Not allowed", "Only the group admin can delete this chat");
    }

    await Chat.findByIdAndDelete(chat._id).exec();
    // End the call before the message cleanup, which can fail.
    const io = req.app.get("io");
    if (io) endCall(io, chat._id);
    await Message.deleteMany({ chat: chat._id }).exec();
    res.status(204).send();
  } catch (err) {
    handleError(res, err);
  }
};

// Add users (by username) to a group. Admin only.
module.exports.addUserToChat = async function (req, res) {
  const usernames = Array.isArray(req.body.users) ? req.body.users : [];
  if (!usernames.length || !usernames.every((u) => typeof u === "string")) {
    return sendError(res, 400, "Bad request", "users must be a list of usernames");
  }

  try {
    const chat = await loadGroupForMember(req, res);
    if (!chat) return;
    if (!sameId(chat.groupadmin, req.user.id)) {
      return sendError(res, 403, "Not authorized", "You are not allowed to add users");
    }

    const users = await User.find({ username: { $in: usernames } }).exec();
    if (!users.length) return sendError(res, 404, "Not Found", "User not found");

    await Chat.updateOne(
      { _id: chat._id },
      { $addToSet: { users: { $each: users.map((u) => u._id) } } },
    ).exec();
    res.status(200).json(await findChat(chat._id));
  } catch (err) {
    handleError(res, err);
  }
};

// Remove a user (by username) from a group. The admin can remove anyone;
// any member can remove themselves (leave). If the admin leaves, the next
// member becomes admin; if nobody is left, the group is deleted.
// Removes a member from a group. Each write only applies if the members and
// admin are unchanged since they were read (otherwise it re-reads and tries
// again), so two people leaving at once can't leave an empty group or an
// admin who is no longer a member.
async function removeMember(chatId, targetId) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await Chat.findById(chatId).select("users groupadmin").lean().exec();
    if (!current || !isMember(current, targetId)) return "gone";

    const remaining = current.users.filter((u) => !sameId(u, targetId));
    const unchanged = {
      _id: chatId,
      users: { $all: current.users, $size: current.users.length },
      groupadmin: current.groupadmin,
    };

    if (!remaining.length) {
      // The caller deletes the messages, after ending the group's call.
      const { deletedCount } = await Chat.deleteOne(unchanged).exec();
      if (deletedCount) return "deleted";
      continue;
    }

    const update = { $pull: { users: targetId } };
    if (sameId(current.groupadmin, targetId)) update.$set = { groupadmin: remaining[0] };
    const { modifiedCount } = await Chat.updateOne(unchanged, update).exec();
    if (modifiedCount) return "removed";
  }
  throw new Error("Group membership kept changing during removal");
}

module.exports.removeUserFromChat = async function (req, res) {
  const { user: username } = req.body;
  if (typeof username !== "string" || !username) {
    return sendError(res, 400, "Bad request", "user must be a username");
  }

  try {
    const chat = await loadGroupForMember(req, res);
    if (!chat) return;

    const target = await User.findOne({ username }).exec();
    if (!target || !isMember(chat, target._id)) {
      return sendError(res, 404, "Not Found", "User is not a member of this group");
    }

    const isAdmin = sameId(chat.groupadmin, req.user.id);
    const isSelf = sameId(target._id, req.user.id);
    if (!isAdmin && !isSelf) {
      return sendError(res, 403, "Not authorized", "Only the group admin can remove other users");
    }

    const result = await removeMember(chat._id, target._id);
    if (result === "gone") {
      return sendError(res, 404, "Not Found", "User is not a member of this group");
    }

    // Stop the removed user's open sockets from getting this room's events.
    const io = req.app.get("io");
    if (io) {
      io.in(String(target._id)).socketsLeave(String(chat._id));
      // Removing the last member deletes the group, which ends its call.
      if (result === "deleted") endCall(io, chat._id);
      else removeUserFromCall(io, target._id, chat._id, isSelf ? "left-group" : "removed");
    }

    if (result === "deleted") {
      await Message.deleteMany({ chat: chat._id }).exec();
      return res.status(204).send();
    }
    res.status(200).json(await findChat(chat._id));
  } catch (err) {
    handleError(res, err);
  }
};

module.exports.findChat = findChat;
