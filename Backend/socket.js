const { Server } = require("socket.io");
const jsonwebtoken = require("jsonwebtoken");
const config = require("./config");
const User = require("./Models/user");
const Chat = require("./Models/chat");
const { isId, sameId, isMember } = require("./Controllers/http");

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
function attachSocket(server, { corsOrigin }) {
  const io = new Server(server, {
    cors: { origin: corsOrigin, methods: ["GET", "POST"] },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      if (!token) throw new Error("No token provided");
      const decoded = jsonwebtoken.verify(token, config.jwtSecret);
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
    socket.emit("connected");

    // Kept for older clients; the personal room is joined on connect.
    socket.on("setup", () => socket.emit("connected"));

    socket.on("join chat", async (chatId) => {
      try {
        if (await memberChat(socket, chatId)) socket.join(String(chatId));
      } catch (err) {
        console.error(err);
      }
    });

    // Typing indicators only go to chat rooms this socket has joined.
    for (const event of ["typing", "stop typing"]) {
      socket.on(event, (chatId) => {
        if (typeof chatId === "string" && socket.rooms.has(chatId)) {
          socket.to(chatId).emit(event, chatId);
        }
      });
    }

    // Ring the other members of a chat. The channel is the chat id and the
    // caller's name comes from the verified token, not the client.
    socket.on("send invite", async (data) => {
      try {
        const chat = await memberChat(socket, data && data.chatId);
        if (!chat) return;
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
