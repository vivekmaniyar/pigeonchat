// Signaling for peer-to-peer WebRTC video calls, carried over socket.io.
//
// A call is the socket.io room "call:<chatId>". Media never touches the
// server: it only tells participants about each other and relays the SDP
// offers/answers and ICE candidates they need to connect directly (a full
// mesh: every participant connects to every other one).
//
// Client -> server
//   call:join   { chatId, audio, video, screen }, ack  -> { ok, channel, peers, maxParticipants } | { ok: false, error }
//   call:signal { to, description?, candidate? }   relayed to `to` if both are in the same call
//   call:media  { audio, video, screen }           mic/camera/screen share state, shown to the others
//   call:leave
// Server -> client
//   call:peer-joined { peerId, userId, username, audio, video, screen }
//   call:peer-left   { peerId }
//   call:peer-media  { peerId, audio, video, screen }
//   call:signal      { from, description?, candidate? }
//   call:ended       { channel, reason }           "left-group", "removed" or "deleted"
//
// Room membership is read from the in-memory adapter, so this assumes a
// single server process (as the rest of the socket layer does).

// Every participant uploads one stream per other participant, so a mesh
// stops being usable on typical connections beyond a handful of people.
const MAX_CALL_PARTICIPANTS = 6;
const MAX_SDP_LENGTH = 64 * 1024;
const MAX_CANDIDATE_LENGTH = 4 * 1024;
const DESCRIPTION_TYPES = new Set(["offer", "answer", "pranswer", "rollback"]);

const CALL_PREFIX = "call:";
const callRoom = (chatId) => `${CALL_PREFIX}${chatId}`;
const isCallRoom = (room) => room.startsWith(CALL_PREFIX);

// The call a socket is in, or null. A socket is in at most one call.
function currentCall(socket) {
  for (const room of socket.rooms) if (isCallRoom(room)) return room;
  return null;
}

// Sockets (on this server) in a room.
function roomSockets(io, room) {
  const ids = io.sockets.adapter.rooms.get(room);
  if (!ids) return [];
  return [...ids].map((id) => io.sockets.sockets.get(id)).filter(Boolean);
}

const mediaState = (data) => ({
  audio: Boolean(data && data.audio),
  video: Boolean(data && data.video),
  screen: Boolean(data && data.screen),
});

const participant = (socket) => ({
  peerId: socket.id,
  userId: socket.data.user.id,
  username: socket.data.user.username,
  ...socket.data.media,
});

// Joins waiting on their membership lookup: { socket, userId, chatId, cancelled }.
// A removal, group deletion or call:leave that happens during the lookup
// cancels the join, so it can't admit the socket with a stale answer.
const pendingJoins = new Set();

const chatKey = (chatId) => String(chatId).toLowerCase();

function cancelPendingJoins(matches) {
  for (const pending of pendingJoins) if (matches(pending)) pending.cancelled = true;
}

function leaveCall(socket, room) {
  socket.leave(room);
  socket.to(room).emit("call:peer-left", { peerId: socket.id });
}

const optionalString = (value, max) =>
  value === undefined || value === null || (typeof value === "string" && value.length <= max);

// Rebuilds a session description from its known fields, or returns null.
function cleanDescription(value) {
  if (!value || typeof value !== "object" || !DESCRIPTION_TYPES.has(value.type)) return null;
  if (!optionalString(value.sdp, MAX_SDP_LENGTH)) return null;
  return { type: value.type, sdp: value.sdp || "" };
}

// Rebuilds an ICE candidate from its known fields. `null` (end of
// candidates) is valid; undefined means "no candidate in this message".
function cleanCandidate(value) {
  if (value === null) return null;
  if (!value || typeof value !== "object") return undefined;
  const { candidate, sdpMid, sdpMLineIndex, usernameFragment } = value;
  if (typeof candidate !== "string" || candidate.length > MAX_CANDIDATE_LENGTH) return undefined;
  if (!optionalString(sdpMid, 256) || !optionalString(usernameFragment, 256)) return undefined;
  if (
    sdpMLineIndex !== undefined &&
    sdpMLineIndex !== null &&
    !(Number.isInteger(sdpMLineIndex) && sdpMLineIndex >= 0 && sdpMLineIndex < 1024)
  ) {
    return undefined;
  }
  return {
    candidate,
    sdpMid: sdpMid ?? null,
    sdpMLineIndex: sdpMLineIndex ?? null,
    usernameFragment: usernameFragment ?? null,
  };
}

function registerCallHandlers(io, socket, { memberChat, isBlocked }) {
  const userId = socket.data.user.id;
  socket.data.media = mediaState(null);

  socket.on("call:join", async (data, ack) => {
    const reply = typeof ack === "function" ? ack : () => {};
    const chatId = data && data.chatId;
    const pending = { socket, userId, chatId: chatKey(chatId), cancelled: false };
    pendingJoins.add(pending);
    try {
      const [chat, blocked] = await Promise.all([memberChat(socket, chatId), isBlocked(userId)]);
      // Re-checked after the lookups: while they ran, the user may have been
      // blocked (and this socket disconnected), removed from the group, or
      // may have left the call.
      if (blocked || !socket.connected || pending.cancelled) {
        return reply({ ok: false, error: "Not allowed" });
      }
      if (!chat) return reply({ ok: false, error: "You are not a member of this chat" });

      const channel = String(chat._id);
      const room = callRoom(channel);
      // Joining again (e.g. after a reconnect) starts over, so the others
      // drop the old connection to this socket.
      const previous = currentCall(socket);
      if (previous) leaveCall(socket, previous);

      // Synchronous from here on: the size check and the join can't be
      // interleaved with another socket's join.
      const others = roomSockets(io, room);
      if (others.length >= MAX_CALL_PARTICIPANTS) {
        return reply({ ok: false, error: `This call is full (${MAX_CALL_PARTICIPANTS} people)` });
      }
      socket.data.media = mediaState(data);
      socket.join(room);
      socket.to(room).emit("call:peer-joined", participant(socket));
      reply({
        ok: true,
        channel,
        peers: others.map(participant),
        maxParticipants: MAX_CALL_PARTICIPANTS,
      });
    } catch (err) {
      console.error(err);
      reply({ ok: false, error: "Could not join the call" });
    } finally {
      pendingJoins.delete(pending);
    }
  });

  socket.on("call:signal", (message) => {
    const room = currentCall(socket);
    if (!room || !message || typeof message !== "object") return;
    const { to } = message;
    if (typeof to !== "string" || to === socket.id) return;
    const members = io.sockets.adapter.rooms.get(room);
    if (!members || !members.has(to)) return;

    const relayed = { from: socket.id };
    if (message.description !== undefined) {
      const description = cleanDescription(message.description);
      if (!description) return;
      relayed.description = description;
    }
    if (message.candidate !== undefined) {
      const candidate = cleanCandidate(message.candidate);
      if (candidate === undefined) return;
      relayed.candidate = candidate;
    }
    if (!("description" in relayed) && !("candidate" in relayed)) return;
    io.to(to).emit("call:signal", relayed);
  });

  socket.on("call:media", (data) => {
    socket.data.media = mediaState(data);
    const room = currentCall(socket);
    if (room) socket.to(room).emit("call:peer-media", { peerId: socket.id, ...socket.data.media });
  });

  socket.on("call:leave", () => {
    cancelPendingJoins((pending) => pending.socket === socket);
    const room = currentCall(socket);
    if (room) leaveCall(socket, room);
  });

  // socket.rooms is still populated while disconnecting.
  socket.on("disconnecting", () => {
    for (const room of socket.rooms) {
      if (isCallRoom(room)) socket.to(room).emit("call:peer-left", { peerId: socket.id });
    }
  });
}

// Takes a user out of a chat's call because they are no longer in the group:
// reason "removed" (by the admin) or "left-group" (they left it themselves).
function removeUserFromCall(io, userId, chatId, reason = "removed") {
  const key = chatKey(chatId);
  cancelPendingJoins((pending) => pending.chatId === key && pending.userId === String(userId));
  const room = callRoom(String(chatId));
  for (const socket of roomSockets(io, room)) {
    if (socket.data.user.id !== String(userId)) continue;
    leaveCall(socket, room);
    socket.emit("call:ended", { channel: String(chatId), reason });
  }
}

// Ends a chat's call for everyone (the group was deleted).
function endCall(io, chatId) {
  const key = chatKey(chatId);
  cancelPendingJoins((pending) => pending.chatId === key);
  const room = callRoom(String(chatId));
  io.to(room).emit("call:ended", { channel: String(chatId), reason: "deleted" });
  io.in(room).socketsLeave(room);
}

module.exports = { registerCallHandlers, removeUserFromCall, endCall, MAX_CALL_PARTICIPANTS };
