import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";
import { API_URL, clearStoredUser, getStoredUser } from "../config/api";

const ChatContext = createContext();

const ChatProvider = ({ children }) => {
  const [selectedChat, setSelectedChat] = useState();
  // Read the saved session once, on first render.
  const [user, setUserState] = useState(getStoredUser);
  const [notification, setNotification] = useState([]);
  const [chats, setChats] = useState();

  // Saves or clears the session in both state and localStorage.
  const setUser = useCallback((nextUser) => {
    if (nextUser) localStorage.setItem("userInfo", JSON.stringify(nextUser));
    else clearStoredUser();
    setUserState(nextUser || null);
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    setSelectedChat(undefined);
    setChats(undefined);
    setNotification([]);
  }, [setUser]);

  // One authenticated socket per signed-in user. It's created disconnected
  // and connected in the effect below, so rendering has no side effects.
  const token = user && user.token;
  const socket = useMemo(
    () => (token ? io(API_URL, { auth: { token }, autoConnect: false }) : null),
    [token],
  );

  useEffect(() => {
    if (!socket) return undefined;
    socket.connect();
    return () => socket.disconnect();
  }, [socket]);

  return (
    <ChatContext.Provider
      value={{
        selectedChat,
        setSelectedChat,
        user,
        setUser,
        logout,
        socket,
        notification,
        setNotification,
        chats,
        setChats,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
};

export const useChatState = () => useContext(ChatContext);

export default ChatProvider;
