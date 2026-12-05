import axios from "axios";

// Backend base URL. Set REACT_APP_API_URL in Frontend/.env.local to point
// elsewhere (e.g. http://localhost:5000 for local development).
export const API_URL =
  import.meta.env.REACT_APP_API_URL || "https://sea-turtle-app-ckm8k.ondigitalocean.app";

export const GIPHY_API_KEY = import.meta.env.REACT_APP_GIPHY_API_KEY || "";

export const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem("userInfo"));
  } catch {
    return null;
  }
};

export const clearStoredUser = () => localStorage.removeItem("userInfo");

// Token of the signed-in session, or null. Async handlers capture it before a
// request and compare afterwards, so a response that arrives after logout
// (or after someone else logs in) is dropped instead of written to state.
export const sessionToken = () => {
  const user = getStoredUser();
  return (user && user.token) || null;
};

// Shared client: sends the stored token and signs out when it's rejected.
export const api = axios.create({ baseURL: API_URL });

api.interceptors.request.use((config) => {
  const user = getStoredUser();
  if (user && user.token) config.headers.Authorization = `Bearer ${user.token}`;
  return config;
});

// Signs out only when the session itself is no longer valid: a 401, or the
// 403 for a blocked account. Other 403s (not a member, not the group admin)
// are ordinary errors for the calling code to show.
const endsSession = (response) =>
  response.status === 401 ||
  (response.status === 403 && response.data && response.data.code === "ACCOUNT_BLOCKED");

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const { response, config = {} } = error;
    const isLogin = /\/users\/(login|register)$/.test(config.url || "");
    const current = getStoredUser();
    // Ignore late failures from an earlier session (e.g. after logging in again).
    const sentWith = (config.headers && config.headers.Authorization) || "";
    const fromCurrentSession = Boolean(current) && sentWith === `Bearer ${current.token}`;
    if (response && endsSession(response) && !isLogin && fromCurrentSession) {
      clearStoredUser();
      window.location.assign("/");
    }
    return Promise.reject(error);
  },
);

export const errorMessage = (error, fallback = "Something went wrong") =>
  (error.response && error.response.data && error.response.data.message) || fallback;
