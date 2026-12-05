import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "../config/api";

// Peer-to-peer WebRTC video call in a chat, signaled over the app's socket
// (see Backend/callSignaling.js). Every participant connects directly to
// every other one (a mesh); media never goes through our server.
//
// Each pair of peers has exactly one offerer: whoever joined later offers to
// everyone already in the call. Both sides always negotiate one audio and
// one video transceiver, so turning the camera on/off or sharing the screen
// is a `replaceTrack` and never needs another offer/answer round. The only
// renegotiation is an ICE restart, again started by the offerer.

const VIDEO_CONSTRAINTS = {
  width: { ideal: 1280 },
  height: { ideal: 720 },
  frameRate: { ideal: 24, max: 30 },
};

const ENDED_MESSAGES = {
  "left-group": "You left this group, so you left the call.",
  removed: "You were removed from this group, so you left the call.",
  deleted: "This group was deleted, so the call ended.",
};

export const canShareScreen = () =>
  typeof navigator !== "undefined" &&
  Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

// Camera and microphone, falling back to whichever one is available. Returns
// an empty list (join without sending media) if neither is.
async function getLocalTracks() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error("Video calls need a secure (https) page in a browser that supports WebRTC.");
  }
  const attempts = [
    { audio: true, video: VIDEO_CONSTRAINTS },
    { audio: true },
    { video: VIDEO_CONSTRAINTS },
  ];
  for (const constraints of attempts) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      return stream.getTracks();
    } catch {
      // Denied or no such device: try the next combination.
    }
  }
  return [];
}

function mediaNotice(audioTrack, cameraTrack) {
  if (audioTrack && cameraTrack) return null;
  if (audioTrack) return "Your camera isn't available. Others can hear you but not see you.";
  if (cameraTrack) return "Your microphone isn't available. Others can see you but not hear you.";
  return "Your camera and microphone aren't available (check the browser's permissions). You can still watch and listen.";
}

// The transceiver carrying `kind` ("audio" | "video") on a connection.
const transceiverFor = (pc, kind) =>
  pc.getTransceivers().find((t) => t.receiver.track && t.receiver.track.kind === kind);

const stopTrack = (track) => {
  if (track) track.stop();
};

// Calls `handler` when `track` ends on its own (stop() doesn't fire it).
// Returns a function that stops listening.
function subscribeEnded(track, handler) {
  track.addEventListener("ended", handler);
  return () => track.removeEventListener("ended", handler);
}

export default function useCall({ socket, channel }) {
  // Each (re)join is a run; state from an earlier run is ignored. A run stops
  // when the user leaves, the call ends or joining fails.
  const [run, setRun] = useState({ id: 1, active: true });
  const [outcome, setOutcome] = useState(null);
  const [joinedRun, setJoinedRun] = useState(null);
  const [peerState, setPeerState] = useState({ runId: null, peers: {} });
  const [localState, setLocalState] = useState({ runId: null });
  const sessionRef = useRef(null);

  const stop = useCallback((kind, message) => {
    setOutcome({ kind, message });
    setRun((current) => ({ ...current, active: false }));
  }, []);

  useEffect(() => {
    if (!run.active || !socket || !channel) return undefined;
    const runId = run.id;
    let active = true;
    const session = {
      iceServers: [],
      peers: new Map(), // peerId -> { pc, isOfferer, queue, stream }
      audioTrack: null,
      cameraTrack: null,
      screenTrack: null,
      joined: false,
      // Id of the call:join waiting for its acknowledgement, or 0.
      pendingJoin: 0,
      joinCount: 0,
      busy: false,
      // Unsubscribers for "ended" listeners on our tracks.
      trackUnsubscribers: [],
    };
    sessionRef.current = session;

    const outgoingVideo = () => session.screenTrack || session.cameraTrack;
    const mediaFlags = () => ({
      audio: Boolean(session.audioTrack && session.audioTrack.enabled),
      video: Boolean(outgoingVideo()),
      screen: Boolean(session.screenTrack),
    });

    const updatePeers = (update) =>
      setPeerState((state) => {
        const peers = state.runId === runId ? state.peers : {};
        const next = update(peers);
        return next === peers && state.runId === runId ? state : { runId, peers: next };
      });
    // Updates a peer that is still in the call (or adds one with create).
    const setPeer = (peerId, patch, create = false) =>
      updatePeers((peers) =>
        create || peers[peerId] ? { ...peers, [peerId]: { ...peers[peerId], ...patch } } : peers,
      );

    // Shows the current local media and tells the other participants.
    const publish = (notice) => {
      if (!active) return;
      const video = outgoingVideo();
      const next = {
        runId,
        preview: video ? new MediaStream([video]) : null,
        mirrored: Boolean(video) && video === session.cameraTrack,
        hasMic: Boolean(session.audioTrack),
        hasCamera: Boolean(session.cameraTrack),
        ...mediaFlags(),
      };
      // `undefined` keeps the current notice; null clears it.
      setLocalState((state) => ({
        ...next,
        notice: notice === undefined && state.runId === runId ? state.notice : notice || null,
      }));
      if (session.joined && socket.connected) socket.emit("call:media", mediaFlags());
    };

    const send = (to, payload) => socket.emit("call:signal", { to, ...payload });

    // Runs signaling steps for one peer in order: an ICE candidate must not
    // be applied while the description it belongs to is still being set.
    const enqueue = (peerId, task) => {
      const entry = session.peers.get(peerId);
      if (!entry) return;
      entry.queue = entry.queue
        .then(() => (session.peers.get(peerId) === entry ? task(entry) : undefined))
        .catch((err) => console.error("Call signaling failed", err));
    };

    const closePeer = (peerId, { silent = false } = {}) => {
      const entry = session.peers.get(peerId);
      if (entry) {
        entry.pc.onicecandidate = null;
        entry.pc.ontrack = null;
        entry.pc.onconnectionstatechange = null;
        entry.pc.close();
        session.peers.delete(peerId);
      }
      if (!silent) {
        updatePeers((peers) => {
          if (!peers[peerId]) return peers;
          const next = { ...peers };
          delete next[peerId];
          return next;
        });
      }
    };
    const closeAllPeers = (options) =>
      [...session.peers.keys()].forEach((id) => closePeer(id, options));

    const sendOffer = async (entry, peerId, options) => {
      const offer = await entry.pc.createOffer(options);
      await entry.pc.setLocalDescription(offer);
      send(peerId, { description: { type: offer.type, sdp: offer.sdp } });
    };

    const restartIce = (peerId) =>
      enqueue(peerId, async (entry) => {
        if (entry.pc.signalingState !== "stable") return;
        await sendOffer(entry, peerId, { iceRestart: true });
      });

    const createPeer = (info, isOfferer) => {
      closePeer(info.peerId);
      const pc = new RTCPeerConnection({ iceServers: session.iceServers });
      // Remote tracks are collected into our own stream: the answerer's
      // tracks don't carry a stream id we could rely on.
      const stream = new MediaStream();
      const entry = { pc, isOfferer, queue: Promise.resolve(), stream };
      session.peers.set(info.peerId, entry);
      setPeer(
        info.peerId,
        {
          peerId: info.peerId,
          username: info.username,
          audio: info.audio,
          video: info.video,
          screen: info.screen,
          stream,
          tracks: 0,
          connection: "connecting",
        },
        true,
      );

      pc.onicecandidate = ({ candidate }) => {
        if (candidate) send(info.peerId, { candidate: candidate.toJSON() });
      };
      pc.ontrack = ({ track }) => {
        if (!stream.getTracks().includes(track)) stream.addTrack(track);
        setPeer(info.peerId, { tracks: stream.getTracks().length });
      };
      pc.onconnectionstatechange = () => {
        setPeer(info.peerId, { connection: pc.connectionState });
        if (pc.connectionState === "failed" && isOfferer) restartIce(info.peerId);
      };
      return entry;
    };

    // We joined after this peer: we make the offer.
    const offerTo = (info) => {
      const { pc } = createPeer(info, true);
      pc.addTransceiver(session.audioTrack || "audio", { direction: "sendrecv" });
      pc.addTransceiver(outgoingVideo() || "video", { direction: "sendrecv" });
      enqueue(info.peerId, (entry) => sendOffer(entry, info.peerId));
    };

    const handleSignal = (message) => {
      if (!message || typeof message.from !== "string") return;
      const { from, description, candidate } = message;
      enqueue(from, async (entry) => {
        const { pc } = entry;
        if (description && description.type === "offer" && !entry.isOfferer) {
          await pc.setRemoteDescription(description);
          // Send our media back on the transceivers the offer created.
          await Promise.all(
            pc.getTransceivers().map((transceiver) => {
              const kind = transceiver.receiver.track && transceiver.receiver.track.kind;
              if (!kind) return null;
              transceiver.direction = "sendrecv";
              return transceiver.sender.replaceTrack(
                kind === "audio" ? session.audioTrack : outgoingVideo(),
              );
            }),
          );
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          send(from, { description: { type: answer.type, sdp: answer.sdp } });
        } else if (description && description.type === "answer" && entry.isOfferer) {
          if (pc.signalingState === "have-local-offer") await pc.setRemoteDescription(description);
        }
        if (candidate) {
          try {
            await pc.addIceCandidate(candidate);
          } catch (err) {
            console.warn("Ignored an ICE candidate", err);
          }
        }
      });
    };

    // Points every connection's sender of `kind` at the current track.
    // Resolves to false if any connection refused the track.
    const refreshSenders = async (kind) => {
      const track = kind === "audio" ? session.audioTrack : outgoingVideo();
      const results = await Promise.all(
        [...session.peers.values()].map((entry) => {
          const transceiver = transceiverFor(entry.pc, kind);
          if (!transceiver) return true;
          return transceiver.sender.replaceTrack(track).then(
            () => true,
            (err) => {
              console.warn(`Could not send the new ${kind} track`, err);
              return false;
            },
          );
        }),
      );
      return results.every(Boolean);
    };

    // A device can disappear mid-call (unplugged, taken by another app).
    // Drop its ended track so the next toggle asks for a new one.
    const onTrackEnded = (track, handler) => {
      session.trackUnsubscribers.push(subscribeEnded(track, handler));
    };
    const watchTrack = (track) => {
      if (!track) return;
      onTrackEnded(track, () => {
        if (!active) return;
        if (session.audioTrack === track) {
          session.audioTrack = null;
          refreshSenders("audio").then(() =>
            publish("Your microphone stopped working. Turn it back on to try again."),
          );
        } else if (session.cameraTrack === track) {
          session.cameraTrack = null;
          refreshSenders("video").then(() =>
            publish("Your camera stopped working. Turn it back on to try again."),
          );
        }
      });
    };

    const stopScreenShare = async () => {
      if (!session.screenTrack) return;
      stopTrack(session.screenTrack);
      session.screenTrack = null;
      await refreshSenders("video");
      publish();
    };

    // Runs one media change at a time; ignores clicks while one is running.
    const exclusive = (task) => async () => {
      if (!active || session.busy) return;
      session.busy = true;
      try {
        await task();
      } finally {
        session.busy = false;
      }
    };

    session.toggleAudio = exclusive(async () => {
      if (session.audioTrack) {
        session.audioTrack.enabled = !session.audioTrack.enabled;
        publish();
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        session.audioTrack = stream.getAudioTracks()[0];
        if (!active) return stopTrack(session.audioTrack);
        watchTrack(session.audioTrack);
        await refreshSenders("audio");
        publish(mediaNotice(session.audioTrack, session.cameraTrack));
      } catch {
        publish("Couldn't turn on the microphone. Check the browser's permissions.");
      }
    });

    // Turning the camera off stops it (so its light goes off) rather than
    // just sending black frames.
    session.toggleVideo = exclusive(async () => {
      if (session.cameraTrack) {
        stopTrack(session.cameraTrack);
        session.cameraTrack = null;
      } else {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ video: VIDEO_CONSTRAINTS });
          session.cameraTrack = stream.getVideoTracks()[0];
          if (!active) return stopTrack(session.cameraTrack);
          watchTrack(session.cameraTrack);
        } catch {
          publish("Couldn't turn on the camera. Check the browser's permissions.");
          return;
        }
      }
      await refreshSenders("video");
      publish(
        session.cameraTrack ? mediaNotice(session.audioTrack, session.cameraTrack) : undefined,
      );
    });

    session.toggleScreenShare = exclusive(async () => {
      if (session.screenTrack) return stopScreenShare();
      let track;
      try {
        const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        track = display.getVideoTracks()[0];
      } catch {
        return; // cancelled the picker
      }
      if (!active) return stopTrack(track);
      // The browser's own "Stop sharing" button ends the track.
      onTrackEnded(track, () => {
        if (active && session.screenTrack === track) stopScreenShare();
      });
      session.screenTrack = track;
      if (!(await refreshSenders("video"))) {
        // Someone would keep getting the camera while we claim to share the
        // screen, so undo it for everyone.
        stopTrack(track);
        session.screenTrack = null;
        await refreshSenders("video");
        publish("Screen sharing didn't start. Try again.");
        return;
      }
      publish();
    });

    const join = () => {
      if (!active) return;
      closeAllPeers();
      session.joined = false;
      session.joinCount += 1;
      const joinId = session.joinCount;
      session.pendingJoin = joinId;
      socket.emit("call:join", { chatId: channel, ...mediaFlags() }, (res) => {
        // Ignore the answer to a join that was superseded (e.g. sent again
        // after a reconnect) or belongs to a run that has stopped.
        if (!active || session.pendingJoin !== joinId) return;
        session.pendingJoin = 0;
        if (!res || !res.ok) {
          stop("error", (res && res.error) || "Could not join the call");
          return;
        }
        session.joined = true;
        setJoinedRun(runId);
        res.peers.forEach(offerTo);
      });
    };

    const onPeerJoined = (info) => {
      if (active && session.joined && info && info.peerId) createPeer(info, false);
    };
    const onPeerLeft = (data) => {
      if (data && data.peerId) closePeer(data.peerId);
    };
    const onPeerMedia = (data) => {
      if (data && data.peerId)
        setPeer(data.peerId, { audio: data.audio, video: data.video, screen: data.screen });
    };
    const onEnded = (data) => {
      if (!data || data.channel !== channel) return;
      session.joined = false;
      stop("ended", ENDED_MESSAGES[data.reason] || "The call ended.");
    };
    // The server forgets this socket's call when the connection drops, and
    // the others close their connections to it, so join again from scratch.
    // A join still waiting for its answer when the connection dropped never
    // gets one, so it's sent again too.
    const onConnect = () => {
      if (session.joined || session.pendingJoin) join();
    };

    socket.on("call:peer-joined", onPeerJoined);
    socket.on("call:peer-left", onPeerLeft);
    socket.on("call:peer-media", onPeerMedia);
    socket.on("call:signal", handleSignal);
    socket.on("call:ended", onEnded);
    socket.on("connect", onConnect);

    (async () => {
      try {
        const { data } = await api.get("/calls/ice-servers", { params: { channel } });
        if (!active) return;
        session.iceServers = data.iceServers;
        const tracks = await getLocalTracks();
        if (!active) {
          tracks.forEach(stopTrack);
          return;
        }
        session.audioTrack = tracks.find((t) => t.kind === "audio") || null;
        session.cameraTrack = tracks.find((t) => t.kind === "video") || null;
        watchTrack(session.audioTrack);
        watchTrack(session.cameraTrack);
        publish(mediaNotice(session.audioTrack, session.cameraTrack));
        if (socket.connected) join();
        else socket.once("connect", join);
      } catch (err) {
        if (active) stop("error", errorMessage(err, err.message || "Could not start the call"));
      }
    })();

    return () => {
      active = false;
      socket.off("call:peer-joined", onPeerJoined);
      socket.off("call:peer-left", onPeerLeft);
      socket.off("call:peer-media", onPeerMedia);
      socket.off("call:signal", handleSignal);
      socket.off("call:ended", onEnded);
      socket.off("connect", onConnect);
      socket.off("connect", join);
      // Also when the join is still waiting for its answer: the server may
      // already have admitted this socket. (The socket outlives this page.)
      if ((session.joined || session.pendingJoin) && socket.connected) socket.emit("call:leave");
      session.joined = false;
      session.pendingJoin = 0;
      closeAllPeers({ silent: true });
      session.trackUnsubscribers.forEach((unsubscribe) => unsubscribe());
      [session.audioTrack, session.cameraTrack, session.screenTrack].forEach(stopTrack);
      if (sessionRef.current === session) sessionRef.current = null;
    };
  }, [socket, channel, run, stop]);

  const leave = useCallback(() => stop("left", null), [stop]);
  const rejoin = useCallback(() => {
    setOutcome(null);
    setRun((current) => ({ id: current.id + 1, active: true }));
  }, []);
  const toggleAudio = useCallback(() => sessionRef.current && sessionRef.current.toggleAudio(), []);
  const toggleVideo = useCallback(() => sessionRef.current && sessionRef.current.toggleVideo(), []);
  const toggleScreenShare = useCallback(
    () => sessionRef.current && sessionRef.current.toggleScreenShare(),
    [],
  );

  let status = "starting";
  if (!run.active) status = outcome ? outcome.kind : "left";
  else if (joinedRun === run.id) status = "in-call";

  const peers = peerState.runId === run.id ? Object.values(peerState.peers) : [];
  const local = localState.runId === run.id ? localState : {};

  return {
    status,
    message: outcome && outcome.message,
    peers,
    local,
    leave,
    rejoin,
    toggleAudio,
    toggleVideo,
    toggleScreenShare,
  };
}
