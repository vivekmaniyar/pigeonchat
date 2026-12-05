import { ViewIcon, AttachmentIcon } from "@chakra-ui/icons";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
  Button,
  useDisclosure,
  FormControl,
  Input,
  useToast,
  Box,
  Icon,
  IconButton,
  Spinner,
} from "@chakra-ui/react";
import Gifmodal from "../Gif/gifmodal";
import { AiOutlineGif } from "react-icons/ai";
import { SearchContextManager } from "@giphy/react-components";
import { api, errorMessage, GIPHY_API_KEY, sessionToken } from "../../config/api";
import { useState } from "react";
import { useChatState } from "../../Context/ChatProvider";
import UserBadgeItem from "../userAvatar/UserBadgeItem";
import UserListItem from "../userAvatar/UserListItem";

const UpdateGroupChatModal = ({
  fetchMessages,
  fetchAgain,
  setFetchAgain,
  onImageUpload,
  onGifClick,
}) => {
  const { isOpen, onOpen, onClose } = useDisclosure();
  const { isOpen: isOpenGif, onOpen: onOpenGif, onClose: onCloseGif } = useDisclosure();
  const [groupChatName, setGroupChatName] = useState();
  const [searchResult, setSearchResult] = useState([]);
  const [loading, setLoading] = useState(false);
  const [renameloading, setRenameLoading] = useState(false);
  const toast = useToast();

  const { selectedChat, setSelectedChat, user } = useChatState();

  const handleSearch = async (query) => {
    if (!query) {
      return;
    }

    try {
      setLoading(true);
      // Use the value just typed (state would be one keystroke behind).
      const { data } = await api.get("/users", { params: { search: query } });
      setLoading(false);
      setSearchResult(data);
    } catch (error) {
      toast({
        title: "Error Occured!",
        description: "Failed to Load the Search Results",
        status: "error",
        duration: 5000,
        isClosable: true,
        position: "bottom-left",
      });
      setLoading(false);
    }
  };

  const handleRename = async () => {
    if (!groupChatName) return;

    const token = sessionToken();
    try {
      setRenameLoading(true);
      const { data } = await api.put(`/chats/${selectedChat._id}`, { chatName: groupChatName });
      if (sessionToken() !== token) return; // session ended meanwhile
      setSelectedChat(data);
      setFetchAgain(!fetchAgain);
      setRenameLoading(false);
    } catch (error) {
      toast({
        title: "Error Occured!",
        description: errorMessage(error),
        status: "error",
        duration: 5000,
        isClosable: true,
        position: "bottom",
      });
      setRenameLoading(false);
    }
    setGroupChatName("");
  };

  const handleAddUser = async (user1) => {
    if (selectedChat.users.find((u) => u._id === user1._id)) {
      toast({
        title: "User Already in group!",
        status: "error",
        duration: 5000,
        isClosable: true,
        position: "bottom",
      });
      return;
    }

    if (selectedChat.groupadmin._id !== user._id) {
      toast({
        title: "Only admins can add someone!",
        status: "error",
        duration: 5000,
        isClosable: true,
        position: "bottom",
      });
      return;
    }

    const token = sessionToken();
    try {
      setLoading(true);
      const { data } = await api.post(`/chats/${selectedChat._id}`, { users: [user1.username] });
      if (sessionToken() !== token) return; // session ended meanwhile

      setSelectedChat(data);
      setFetchAgain(!fetchAgain);
      setLoading(false);
    } catch (error) {
      toast({
        title: "Error Occured!",
        description: errorMessage(error),
        status: "error",
        duration: 5000,
        isClosable: true,
        position: "bottom",
      });
      setLoading(false);
    }
    setGroupChatName("");
  };

  const handleRemove = async (user1) => {
    if (selectedChat.groupadmin._id !== user._id && user1._id !== user._id) {
      toast({
        title: "Only admins can remove someone!",
        status: "error",
        duration: 5000,
        isClosable: true,
        position: "bottom",
      });
      return;
    }

    const token = sessionToken();
    try {
      setLoading(true);
      // fetch() never resolved to { data }, so the chat state was lost; use the
      // API client, which returns the updated chat.
      const { data } = await api.delete(`/chats/removeuser/${selectedChat._id}`, {
        data: { user: user1.username },
      });
      if (sessionToken() !== token) return; // session ended meanwhile

      if (user1._id === user._id) {
        // We left: close the chat. Fetching its messages now would be refused.
        setSelectedChat();
      } else {
        setSelectedChat(data);
        fetchMessages();
      }
      setFetchAgain(!fetchAgain);
      setLoading(false);
    } catch (error) {
      toast({
        title: "Error Occured!",
        description: errorMessage(error),
        status: "error",
        duration: 5000,
        isClosable: true,
        position: "bottom",
      });
      setLoading(false);
    }
    setGroupChatName("");
  };

  const handleImageUpload = () => {
    onImageUpload.open();
    onClose();
  };

  return (
    <>
      <div style={{ display: "flex", columnGap: "10px", justifyContent: "space-between" }}>
        <IconButton aria-label="Group settings" onClick={onOpen} icon={<ViewIcon />} />
        <IconButton
          aria-label="Send an image"
          icon={<AttachmentIcon />}
          onClick={handleImageUpload}
        />
        <Icon as={AiOutlineGif} onClick={onOpenGif} style={{ cursor: "pointer" }} />
      </div>

      <Modal onClose={onClose} isOpen={isOpen} isCentered>
        <ModalOverlay />
        <ModalContent>
          <ModalHeader fontSize="35px" fontFamily="Work sans" d="flex" justifyContent="center">
            {selectedChat.chatName}
          </ModalHeader>

          <ModalCloseButton />
          <ModalBody d="flex" flexDir="column" alignItems="center">
            <Box w="100%" d="flex" flexWrap="wrap" pb={3}>
              {selectedChat.users.map((u) => (
                <UserBadgeItem
                  key={u._id}
                  user={u}
                  admin={selectedChat.groupadmin}
                  handleFunction={() => handleRemove(u)}
                />
              ))}
            </Box>
            <FormControl d="flex">
              <Input
                placeholder="Chat Name"
                mb={3}
                value={groupChatName}
                onChange={(e) => setGroupChatName(e.target.value)}
              />
              <Button
                variant="solid"
                colorScheme="teal"
                ml={1}
                isLoading={renameloading}
                onClick={handleRename}
              >
                Update
              </Button>
            </FormControl>
            <FormControl>
              <Input
                placeholder="Add User to group"
                mb={1}
                onChange={(e) => handleSearch(e.target.value)}
              />
            </FormControl>

            {loading ? (
              <Spinner size="lg" />
            ) : (
              searchResult?.map((user) => (
                <UserListItem
                  key={user._id}
                  user={user}
                  handleFunction={() => handleAddUser(user)}
                />
              ))
            )}
          </ModalBody>
          <ModalFooter>
            <Button onClick={() => handleRemove(user)} colorScheme="red">
              Leave Group
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
      <Modal size="lg" onClose={onCloseGif} isOpen={isOpenGif} isCentered>
        <ModalOverlay />
        <ModalContent h="410px">
          <ModalHeader fontSize="40px" fontFamily="Work sans" d="flex" justifyContent="center">
            Gif Search
          </ModalHeader>
          <ModalCloseButton />
          <ModalBody d="flex" flexDir="column" alignItems="center" justifyContent="space-between">
            <SearchContextManager apiKey={GIPHY_API_KEY}>
              <Gifmodal onGifClick={onGifClick} />
            </SearchContextManager>
          </ModalBody>
        </ModalContent>
      </Modal>
    </>
  );
};

export default UpdateGroupChatModal;
