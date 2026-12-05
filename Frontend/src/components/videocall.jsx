import { useState } from "react";
import { Box, Button, Spinner, Text } from "@chakra-ui/react";
import { useChatState } from "../Context/ChatProvider";
import useCall, { canShareScreen } from "../hooks/useCall";
import VideoTile from "./call/VideoTile";
import CallControls from "./call/CallControls";

// The channel is the chat id. The backend checks chat membership before
// handing out ICE servers and before letting this socket into the call.
const channelFromUrl = () => new URLSearchParams(window.location.search).get("channel") || "";

const FullScreenMessage = ({ children }) => (
  <Box
    display="flex"
    flexDir="column"
    flex="1"
    h="100vh"
    alignItems="center"
    justifyContent="center"
    rowGap={4}
    px={4}
    textAlign="center"
    bg="gray.900"
    color="white"
  >
    {children}
  </Box>
);

const closeWindow = () => window.close();

const remoteTile = (peer, props) => (
  <VideoTile
    key={peer.peerId}
    stream={peer.stream}
    trackCount={peer.tracks}
    name={peer.username}
    showVideo={peer.video && peer.tracks > 0}
    audioOff={!peer.audio}
    contain={Boolean(peer.screen)}
    connection={peer.connection === "connected" ? null : peer.connection}
    {...props}
  />
);

export default function Videocall() {
  const [channel] = useState(channelFromUrl);
  const [screenShareSupported] = useState(canShareScreen);
  const { user, socket } = useChatState();
  const call = useCall({ socket, channel });
  const { status, local, peers } = call;

  if (!user || !socket) {
    return (
      <FullScreenMessage>
        <Text>Sign in to PigeonChat in this browser to join the call.</Text>
      </FullScreenMessage>
    );
  }

  if (!channel) {
    return (
      <FullScreenMessage>
        <Text>This call link is incomplete.</Text>
      </FullScreenMessage>
    );
  }

  if (status === "starting") {
    return (
      <FullScreenMessage>
        <Spinner size="xl" />
        <Text>Starting the call…</Text>
      </FullScreenMessage>
    );
  }

  if (status !== "in-call") {
    const text = call.message || (status === "left" ? "You left the call." : "The call ended.");
    return (
      <FullScreenMessage>
        <Text>{text}</Text>
        <Box display="flex" columnGap={3}>
          {status !== "ended" && (
            <Button colorScheme="teal" onClick={call.rejoin}>
              {status === "error" ? "Try again" : "Join again"}
            </Button>
          )}
          <Button variant="outline" colorScheme="whiteAlpha" onClick={closeWindow}>
            Close window
          </Button>
        </Box>
      </FullScreenMessage>
    );
  }

  const leave = () => {
    call.leave();
    // Works because this tab was opened by the app; otherwise the "You left
    // the call" screen stays up.
    window.close();
  };

  const localTile = (props) => (
    <VideoTile
      stream={local.preview}
      trackCount={local.preview ? 1 : 0}
      name={`${user.username} (you)`}
      showVideo={Boolean(local.preview)}
      audioOff={!local.audio}
      muted
      mirrored={local.mirrored}
      contain={Boolean(local.screen)}
      {...props}
    />
  );

  let stage;
  if (peers.length === 0) {
    stage = (
      <Box position="relative" h="100%">
        {localTile({ h: "100%" })}
        <Box position="absolute" top={4} left={0} right={0} textAlign="center">
          <Text
            display="inline-block"
            bg="blackAlpha.700"
            color="white"
            px={3}
            py={1}
            borderRadius="md"
          >
            Waiting for others to join…
          </Text>
        </Box>
      </Box>
    );
  } else if (peers.length === 1) {
    // One-to-one: the other person fills the screen, you're in the corner.
    stage = (
      <Box position="relative" h="100%">
        {remoteTile(peers[0], { h: "100%" })}
        {localTile({
          position: "absolute",
          right: 4,
          bottom: 4,
          w: { base: "120px", md: "240px" },
          h: { base: "160px", md: "135px" },
          minH: 0,
          boxShadow: "dark-lg",
        })}
      </Box>
    );
  } else {
    stage = (
      <Box
        display="grid"
        h="100%"
        gap={3}
        gridTemplateColumns="repeat(auto-fit, minmax(min(100%, 320px), 1fr))"
        gridAutoRows="minmax(160px, 1fr)"
        overflowY="auto"
      >
        {localTile()}
        {peers.map((peer) => remoteTile(peer))}
      </Box>
    );
  }

  return (
    <Box
      display="flex"
      flexDir="column"
      flex="1"
      minW={0}
      h="100vh"
      bg="gray.900"
      color="white"
      px={4}
      pt={4}
    >
      {local.notice && (
        <Text mb={3} px={3} py={2} borderRadius="md" bg="yellow.700" fontSize="sm">
          {local.notice}
        </Text>
      )}
      <Box flex="1" minH={0}>
        {stage}
      </Box>
      <CallControls
        audio={Boolean(local.audio)}
        video={Boolean(local.hasCamera)}
        screen={Boolean(local.screen)}
        canShareScreen={screenShareSupported}
        onToggleAudio={call.toggleAudio}
        onToggleVideo={call.toggleVideo}
        onToggleScreen={call.toggleScreenShare}
        onLeave={leave}
      />
    </Box>
  );
}
