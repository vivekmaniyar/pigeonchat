const { Server } = require("socket.io");
const jsonwebtoken = require("jsonwebtoken");
const config = require("./config");
const User = require("./Models/user");
const Chat = require("./Models/chat");
const { isId, sameId, isMember } = require("./Controllers/http");
const { registerCallHandlers } = require("./callSignaling");

// True if the user is (now) blocked or gone.
async function isBlocked(userId) {
  const user = await User.findById(userId).select("isBlocked").exec();
  return !user || user.isBlocked;
}

// Returns the chat if the socket's user is a member of it, otherwise null.
async function memberChat(socket, chatId) {
  if (!isId(chatId)) return null;
  const chat = await Chat.findById(chatId).exec();
  return chat && isMember(chat, socket.data.user.id) ? chat : null;
}

// Real-time layer. Every connection must present the same JWT the REST API
// uses (socket.io `auth: { token }`). Rooms:
//   <userId>  personal room, joined automatically on connect
//   <chatId>  joined via "join chat" after a membership check
//   call:<chatId>  a video call in that chat (see callSignaling.js)
function attachSocket(server, { corsOrigin }) {
  const io = new Server(server, {
    cors: { origin: corsOrigin, methods: ["GET", "POST"] },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      if (!token) throw new Error("No token provided");
      const decoded = jsonwebtoken.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
      const user = await User.findById(decoded.userId).select("username isBlocked").exec();
      if (!user || user.isBlocked) throw new Error("Not allowed");
      socket.data.user = { id: String(user._id), username: user.username };
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const { id: userId, username } = socket.data.user;
    socket.join(userId);
    // The handshake checked the block status before joining the personal
    // room. If a block landed in between, its disconnect missed this socket,
    // so check again now that the socket is in the room.
    isBlocked(userId)
      .then((blocked) => {
        if (blocked) socket.disconnect(true);
        else socket.emit("connected");
      })
      .catch((err) => {
        console.error(err);
        socket.disconnect(true);
      });

    // Kept for older clients; the personal room is joined on connect.
    socket.on("setup", () => socket.emit("connected"));

    // The optional ack tells the client when it is in the room, so it only
    // sends typing events once they can be relayed.
    socket.on("join chat", async (chatId, ack) => {
      let joined = false;
      try {
        if (await memberChat(socket, chatId)) {
          socket.join(String(chatId));
          joined = true;
        }
      } catch (err) {
        console.error(err);
      }
      if (typeof ack === "function") ack(joined);
    });

    // Typing indicators only go to chat rooms this socket has joined.
    for (const event of ["typing", "stop typing"]) {
      socket.on(event, (chatId) => {
        if (typeof chatId === "string" && socket.rooms.has(chatId)) {
          socket.to(chatId).emit(event, chatId);
        }
      });
    }

    registerCallHandlers(io, socket, { memberChat, isBlocked });

    // Ring the other members of a chat. The channel is the chat id and the
    // caller's name comes from the verified token, not the client.
    socket.on("send invite", async (data) => {
      try {
        const [chat, blocked] = await Promise.all([
          memberChat(socket, data && data.chatId),
          isBlocked(userId),
        ]);
        // Re-checked after the lookups: the user may have been blocked (and
        // this socket disconnected) while they ran.
        if (!chat || blocked || !socket.connected) return;
        chat.users
          .filter((u) => !sameId(u, userId))
          .forEach((u) =>
            io.to(String(u)).emit("receive call", { from: username, channel: String(chat._id) }),
          );
      } catch (err) {
        console.error(err);
      }
    });
  });

  return io;
}

module.exports = { attachSocket };
