import { Box, Text } from "@chakra-ui/layout";
import "./styles.css";
import { Spinner, useToast } from "@chakra-ui/react";
import { useCallback, useEffect, useRef, useState } from "react";
import ScrollableChat from "./ScrollableChat";
import ChatHeader from "./ChatHeader";
import IncomingCall from "./IncomingCall";
import MessageComposer from "./MessageComposer";
import { useChatState } from "../Context/ChatProvider";
import { api } from "../config/api";
import useUploadWidget from "../hooks/useUploadWidget";

const TYPING_TIMEOUT_MS = 3000;

const SingleChat = ({ fetchAgain, setFetchAgain }) => {
  // Messages are stored with the id of the chat they belong to, so "loading"
  // is derived (selected chat's messages not loaded yet) instead of being set
  // at the start of an effect.
  const [messageState, setMessageState] = useState({ chatId: null, messages: [] });
  const [newMessage, setNewMessage] = useState("");
  // Id of the chat someone is typing in; the indicator shows only for the open chat.
  const [typingChatId, setTypingChatId] = useState(null);
  const toast = useToast();

  const { selectedChat, setSelectedChat, user, socket, setNotification } = useChatState();
  const selectedChatId = selectedChat ? selectedChat._id : null;

  const messages = messageState.chatId === selectedChatId ? messageState.messages : [];
  const loading = Boolean(selectedChatId) && messageState.chatId !== selectedChatId;
  const istyping = Boolean(selectedChatId) && typingChatId === selectedChatId;

  // Latest selected chat for socket handlers, which are registered once.
  const selectedChatIdRef = useRef(selectedChatId);
  const typingRef = useRef(false);
  // Chat room the server has confirmed this socket joined; typing events are
  // only sent there (before that, the server would drop them).
  const joinedChatRef = useRef(null);
  const typingTimerRef = useRef();

  useEffect(() => {
    selectedChatIdRef.current = selectedChatId;
  }, [selectedChatId]);

  const appendMessage = useCallback((message) => {
    const chatId = message.chat && message.chat._id;
    setMessageState((state) =>
      state.chatId === chatId ? { ...state, messages: [...state.messages, message] } : state,
    );
  }, []);

  const showError = useCallback(
    (description) =>
      toast({
        title: "Error Occured!",
        description,
        status: "error",
        duration: 5000,
        isClosable: true,
        position: "bottom",
      }),
    [toast],
  );

  const fetchMessages = useCallback(async () => {
    const chatId = selectedChatIdRef.current;
    if (!chatId) return;
    try {
      const { data } = await api.get(`/messages/${chatId}`);
      // Ignore the response if the user has switched chats meanwhile.
      if (selectedChatIdRef.current === chatId) setMessageState({ chatId, messages: data });
    } catch {
      if (selectedChatIdRef.current === chatId) setMessageState({ chatId, messages: [] });
      showError("Failed to Load the Messages");
    }
  }, [showError]);

  // Load messages and join the chat's socket room when the selection changes
  // (and again after a reconnect, since rooms are per connection).
  useEffect(() => {
    if (!selectedChatId) return undefined;
    fetchMessages();
    if (!socket) return undefined;
    const chatId = selectedChatId;
    const join = () =>
      socket.emit("join chat", chatId, (joined) => {
        if (joined && selectedChatIdRef.current === chatId) joinedChatRef.current = chatId;
      });
    const leave = () => {
      joinedChatRef.current = null;
    };
    join();
    socket.on("connect", join);
    socket.on("disconnect", leave);
    return () => {
      socket.off("connect", join);
      socket.off("disconnect", leave);
      // Switching chats: end the typing indicator in the chat we're leaving.
      clearTimeout(typingTimerRef.current);
      if (typingRef.current) socket.emit("stop typing", chatId);
      typingRef.current = false;
      joinedChatRef.current = null;
    };
  }, [selectedChatId, socket, fetchMessages]);

  // Socket listeners: registered once per socket and removed on cleanup, so
  // they never stack up (that caused duplicated messages).
  useEffect(() => {
    if (!socket) return undefined;

    const onTyping = (chatId) => setTypingChatId(chatId);
    const onStopTyping = (chatId) =>
      setTypingChatId((current) => (current === chatId ? null : current));
    const onMessage = (message) => {
      if (message.chat._id === selectedChatIdRef.current) {
        appendMessage(message);
      } else {
        setNotification((list) =>
          list.some((n) => n._id === message._id) ? list : [message, ...list],
        );
      }
      setFetchAgain((value) => !value);
    };
    const onCall = (data) => {
      toast({
        title: "Video Call",
        description: `${data.from} is calling you`,
        status: "info",
        duration: null,
        isClosable: true,
        position: "top-right",
        render: () => (
          <IncomingCall from={data.from} channel={data.channel} onDone={() => toast.closeAll()} />
        ),
      });
    };

    socket.on("typing", onTyping);
    socket.on("stop typing", onStopTyping);
    socket.on("message recieved", onMessage);
    socket.on("receive call", onCall);
    return () => {
      socket.off("typing", onTyping);
      socket.off("stop typing", onStopTyping);
      socket.off("message recieved", onMessage);
      socket.off("receive call", onCall);
    };
  }, [socket, toast, appendMessage, setNotification, setFetchAgain]);

  useEffect(() => () => clearTimeout(typingTimerRef.current), []);

  const stopTyping = (chatId) => {
    clearTimeout(typingTimerRef.current);
    if (typingRef.current && socket) socket.emit("stop typing", chatId);
    typingRef.current = false;
  };

  const sendMessage = async (event) => {
    const text = newMessage.trim();
    if (event.key !== "Enter" || !text || !selectedChatId) return;

    const chatId = selectedChatId;
    stopTyping(chatId);
    setNewMessage("");
    try {
      // The server saves the message and delivers it to the other members.
      const { data } = await api.post("/messages", { message: text, chatId });
      appendMessage(data);
      setFetchAgain((value) => !value);
    } catch {
      // Put the text back only if the user is still in that chat and hasn't
      // started typing something new.
      if (selectedChatIdRef.current === chatId) {
        setNewMessage((current) => current || text);
      }
      showError("Failed to send the Message");
    }
  };

  const typingHandler = (e) => {
    setNewMessage(e.target.value);
    if (!socket || !selectedChatId || joinedChatRef.current !== selectedChatId) return;

    const chatId = selectedChatId;
    if (!typingRef.current) {
      typingRef.current = true;
      socket.emit("typing", chatId);
    }
    clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => stopTyping(chatId), TYPING_TIMEOUT_MS);
  };

  // Rings the other member(s) and opens the call in a new tab. The call
  // channel is the chat id; the backend checks membership before letting
  // anyone into the call.
  const handleVideoCall = () => {
    if (!selectedChatId) return;
    if (socket) socket.emit("send invite", { chatId: selectedChatId });
    window.open(`/videocall?channel=${encodeURIComponent(selectedChatId)}`, "_blank", "noopener");
  };

  const handleImageUpload = useUploadWidget(setNewMessage);

  const handleGifClick = (gif, e) => {
    setNewMessage(gif.images.original.url);
    e.preventDefault();
  };

  if (!selectedChat) {
    return (
      <Box d="flex" alignItems="center" justifyContent="center" h="100%">
        <Text fontSize="3xl" pb={3} fontFamily="Work sans">
          Click on a user to start chatting
        </Text>
      </Box>
    );
  }

  return (
    <>
      <ChatHeader
        chat={selectedChat}
        user={user}
        onBack={() => setSelectedChat("")}
        fetchMessages={fetchMessages}
        fetchAgain={fetchAgain}
        setFetchAgain={setFetchAgain}
        onImageUpload={handleImageUpload}
        onGifClick={handleGifClick}
        onVideoCall={handleVideoCall}
      />
      <Box
        d="flex"
        flexDir="column"
        justifyContent="flex-end"
        p={3}
        bg="#E8E8E8"
        w="100%"
        h="100%"
        borderRadius="lg"
        overflowY="hidden"
      >
        {loading ? (
          <Spinner size="xl" w={20} h={20} alignSelf="center" margin="auto" />
        ) : (
          <div className="messages">
            <ScrollableChat messages={messages} />
          </div>
        )}
        <MessageComposer
          value={newMessage}
          onChange={typingHandler}
          onKeyDown={sendMessage}
          isTyping={istyping}
        />
      </Box>
    </>
  );
};

export default SingleChat;
