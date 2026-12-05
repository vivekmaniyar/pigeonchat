import { Box, Button, Text } from "@chakra-ui/react";

// Toast body for an incoming video call.
const IncomingCall = ({ from, channel, onDone }) => {
  const accept = () => {
    window.open(`/videocall?channel=${encodeURIComponent(channel)}`, "_blank", "noopener");
    onDone();
  };

  return (
    <Box
      display="flex"
      justifyContent="space-between"
      alignItems="center"
      w="100%"
      bg="white"
      border="1px solid black"
      p={3}
    >
      <Text>{`${from} is calling you`}</Text>
      <Box display="flex" columnGap={2}>
        <Button colorScheme="green" size="sm" onClick={accept}>
          Accept
        </Button>
        <Button colorScheme="red" size="sm" onClick={onDone}>
          Decline
        </Button>
      </Box>
    </Box>
  );
};

export default IncomingCall;
