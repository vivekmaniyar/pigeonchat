import { useEffect, useRef, useState } from "react";
import { Avatar, Box, Button, Text } from "@chakra-ui/react";
import { FaMicrophoneSlash } from "react-icons/fa";

const CONNECTION_LABELS = {
  new: "Connecting…",
  connecting: "Connecting…",
  disconnected: "Reconnecting…",
  failed: "Connection lost",
};

// One participant's video (or their initials when the camera is off). The
// <video> element stays mounted even without video, because it also plays
// the participant's audio.
const VideoTile = ({
  stream,
  trackCount = 0,
  name,
  showVideo,
  audioOff,
  muted = false,
  mirrored = false,
  // Screen shares are letterboxed rather than cropped.
  contain = false,
  connection,
  ...boxProps
}) => {
  const videoRef = useRef(null);
  // Browsers can refuse to autoplay sound until the user interacts.
  const [needsClick, setNeedsClick] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.srcObject !== stream) video.srcObject = stream || null;
    if (!stream || !trackCount) return;
    video
      .play()
      .then(() => setNeedsClick(false))
      .catch((err) => {
        if (err && err.name === "NotAllowedError") setNeedsClick(true);
      });
  }, [stream, trackCount]);

  const playWithSound = () => {
    const video = videoRef.current;
    if (video)
      video.play().then(
        () => setNeedsClick(false),
        () => {},
      );
  };

  const status = connection && CONNECTION_LABELS[connection];

  return (
    <Box
      position="relative"
      bg="gray.800"
      borderRadius="lg"
      overflow="hidden"
      minH="120px"
      {...boxProps}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        style={{
          display: showVideo ? "block" : "none",
          width: "100%",
          height: "100%",
          objectFit: contain ? "contain" : "cover",
          transform: mirrored ? "scaleX(-1)" : undefined,
        }}
      >
        {/* A live call has no captions; the empty track keeps the element valid. */}
        <track kind="captions" />
      </video>
      {!showVideo && (
        <Box
          position="absolute"
          inset={0}
          display="flex"
          alignItems="center"
          justifyContent="center"
        >
          <Avatar name={name} size="xl" />
        </Box>
      )}
      {status && (
        <Box
          position="absolute"
          inset={0}
          display="flex"
          alignItems="center"
          justifyContent="center"
          bg="blackAlpha.500"
        >
          <Text color="white" fontWeight="semibold">
            {status}
          </Text>
        </Box>
      )}
      {needsClick && (
        <Box
          position="absolute"
          inset={0}
          display="flex"
          alignItems="center"
          justifyContent="center"
        >
          <Button colorScheme="teal" onClick={playWithSound}>
            Click to hear {name}
          </Button>
        </Box>
      )}
      <Box
        position="absolute"
        left={2}
        bottom={2}
        px={2}
        py={1}
        borderRadius="md"
        bg="blackAlpha.700"
        color="white"
        fontSize="sm"
        display="flex"
        alignItems="center"
        columnGap={2}
        maxW="calc(100% - 16px)"
      >
        {audioOff && <FaMicrophoneSlash aria-label="Microphone off" />}
        <Text isTruncated>{name}</Text>
      </Box>
    </Box>
  );
};

export default VideoTile;
