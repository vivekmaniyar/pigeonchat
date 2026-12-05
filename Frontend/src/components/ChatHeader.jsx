import { ArrowBackIcon } from "@chakra-ui/icons";
import { Box, IconButton } from "@chakra-ui/react";
import { getSender, getSenderFull } from "../config/ChatLogics";
import ProfileModal from "./miscellaneous/ProfileModal";
import UpdateGroupChatModal from "./miscellaneous/UpdateGroupChatModal";

// Title bar of the open chat: back button, chat name and the chat's actions.
const ChatHeader = ({
  chat,
  user,
  onBack,
  fetchMessages,
  fetchAgain,
  setFetchAgain,
  onImageUpload,
  onGifClick,
  onVideoCall,
}) => (
  <Box
    fontSize={{ base: "28px", md: "30px" }}
    pb={3}
    px={2}
    w="100%"
    fontFamily="Work sans"
    d="flex"
    justifyContent={{ base: "space-between" }}
    alignItems="center"
  >
    <IconButton
      aria-label="Back to chats"
      d={{ base: "flex", md: "none" }}
      icon={<ArrowBackIcon />}
      onClick={onBack}
    />
    {chat.isGroupChat ? (
      <>
        {chat.chatName.toUpperCase()}
        <UpdateGroupChatModal
          fetchMessages={fetchMessages}
          fetchAgain={fetchAgain}
          setFetchAgain={setFetchAgain}
          onImageUpload={onImageUpload}
          onGifClick={onGifClick}
          onVideoCall={onVideoCall}
        />
      </>
    ) : (
      <>
        {getSender(user, chat.users)}
        <ProfileModal
          user={getSenderFull(user, chat.users)}
          onImageUpload={onImageUpload}
          onGifClick={onGifClick}
          onVideoCall={onVideoCall}
        />
      </>
    )}
  </Box>
);

export default ChatHeader;
