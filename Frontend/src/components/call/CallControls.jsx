import { Box, IconButton, Tooltip } from "@chakra-ui/react";
import {
  FaDesktop,
  FaMicrophone,
  FaMicrophoneSlash,
  FaPhoneSlash,
  FaVideo,
  FaVideoSlash,
} from "react-icons/fa";

const ControlButton = ({ label, icon, onClick, active = true, colorScheme }) => (
  <Tooltip label={label} hasArrow>
    <IconButton
      aria-label={label}
      icon={icon}
      onClick={onClick}
      isRound
      size="lg"
      colorScheme={colorScheme || (active ? "gray" : "red")}
    />
  </Tooltip>
);

// Bottom bar of the call: microphone, camera, screen share and hang up.
const CallControls = ({
  audio,
  video,
  screen,
  canShareScreen,
  onToggleAudio,
  onToggleVideo,
  onToggleScreen,
  onLeave,
}) => (
  <Box display="flex" justifyContent="center" columnGap={4} py={4}>
    <ControlButton
      label={audio ? "Mute microphone" : "Unmute microphone"}
      icon={audio ? <FaMicrophone /> : <FaMicrophoneSlash />}
      active={audio}
      onClick={onToggleAudio}
    />
    <ControlButton
      label={video ? "Turn camera off" : "Turn camera on"}
      icon={video ? <FaVideo /> : <FaVideoSlash />}
      active={video}
      onClick={onToggleVideo}
    />
    {canShareScreen && (
      <ControlButton
        label={screen ? "Stop sharing your screen" : "Share your screen"}
        icon={<FaDesktop />}
        colorScheme={screen ? "teal" : "gray"}
        onClick={onToggleScreen}
      />
    )}
    <ControlButton label="Leave call" icon={<FaPhoneSlash />} colorScheme="red" onClick={onLeave} />
  </Box>
);

export default CallControls;
