import React, { useEffect, useState } from "react";
import AgoraUIKit from "agora-react-uikit";
import { Box, Button, Spinner, Text } from "@chakra-ui/react";
import { api, errorMessage } from "../config/api";

// The channel is the chat id. The backend checks chat membership and issues
// the Agora token; the app certificate stays on the server.
const channelFromUrl = () => new URLSearchParams(window.location.search).get("channel") || "";

export default function Videocall() {
  const [channel] = useState(channelFromUrl);
  const [call, setCall] = useState({ status: "loading" });
  const [inCall, setInCall] = useState(true);
  // Bumped by "Join again" to fetch a fresh token (they expire after an hour).
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .get("/calls/token", { params: { channel } })
      .then(({ data }) => {
        if (!cancelled) setCall({ status: "ready", ...data });
      })
      .catch((error) => {
        if (!cancelled)
          setCall({ status: "error", message: errorMessage(error, "Could not start the call") });
      });
    return () => {
      cancelled = true;
    };
  }, [channel, attempt]);

  const rejoin = () => {
    setCall({ status: "loading" });
    setInCall(true);
    setAttempt((value) => value + 1);
  };

  if (call.status === "loading") {
    return (
      <Box display="flex" h="100vh" alignItems="center" justifyContent="center">
        <Spinner size="xl" />
      </Box>
    );
  }

  if (call.status === "error") {
    return (
      <Box display="flex" h="100vh" alignItems="center" justifyContent="center">
        <Text>{call.message}</Text>
      </Box>
    );
  }

  const rtcProps = {
    appId: call.appId,
    channel: call.channel,
    token: call.token,
    uid: call.uid,
    activeSpeaker: true,
  };

  const callbacks = {
    EndCall: () => {
      setInCall(false);
      window.close();
    },
  };

  return inCall ? (
    <div style={{ display: "flex", width: "100vw", height: "100vh", flex: 1 }}>
      <AgoraUIKit rtcProps={rtcProps} callbacks={callbacks} />
    </div>
  ) : (
    <Box display="flex" h="100vh" alignItems="center" justifyContent="center">
      <Button colorScheme="teal" onClick={rejoin}>
        Join again
      </Button>
    </Box>
  );
}
