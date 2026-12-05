import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { io } from "socket.io-client";
import { API_URL, clearStoredUser, getStoredUser } from "../config/api";

const ChatContext = createContext();

const ChatProvider = ({ children }) => {
  const [selectedChat, setSelectedChat] = useState();
  // Read the saved session once, on first render.
  const [user, setUserState] = useState(getStoredUser);
  const [notification, setNotification] = useState([]);
  const [chats, setChats] = useState();
  // Token of the current session, read synchronously by setUser.
  const tokenRef = useRef(user && user.token);

  // Saves or clears the session in both state and localStorage. When the
  // signed-in identity changes (logout, or a different login), the previous
  // user's chats, selection and notifications are cleared.
  const setUser = useCallback((nextUser) => {
    if (nextUser) localStorage.setItem("userInfo", JSON.stringify(nextUser));
    else clearStoredUser();
    const nextToken = (nextUser && nextUser.token) || null;
    if (nextToken !== tokenRef.current) {
      setSelectedChat(undefined);
      setChats(undefined);
      setNotification([]);
    }
    tokenRef.current = nextToken;
    setUserState(nextUser || null);
  }, []);

  const logout = useCallback(() => setUser(null), [setUser]);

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

  // Memoized so consumers re-render only when one of these values changes,
  // not on every render of the provider.
  const value = useMemo(
    () => ({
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
    }),
    [selectedChat, user, setUser, logout, socket, notification, chats],
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
};

export const useChatState = () => useContext(ChatContext);

export default ChatProvider;
