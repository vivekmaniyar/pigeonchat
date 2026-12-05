import axios from "axios";

// Backend base URL. Set REACT_APP_API_URL in Frontend/.env to point
// elsewhere (e.g. http://localhost:5000 for local development).
export const API_URL =
  process.env.REACT_APP_API_URL || "https://sea-turtle-app-ckm8k.ondigitalocean.app";

export const GIPHY_API_KEY = process.env.REACT_APP_GIPHY_API_KEY || "";

export const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem("userInfo"));
  } catch {
    return null;
  }
};

export const clearStoredUser = () => localStorage.removeItem("userInfo");

// Shared client: sends the stored token and signs out when it's rejected.
export const api = axios.create({ baseURL: API_URL });

api.interceptors.request.use((config) => {
  const user = getStoredUser();
  if (user && user.token) config.headers.Authorization = `Bearer ${user.token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response && error.response.status;
    const isLogin = error.config && /\/users\/(login|register)$/.test(error.config.url || "");
    if ((status === 401 || status === 403) && !isLogin && getStoredUser()) {
      // Expired token or blocked account: back to the login page.
      clearStoredUser();
      window.location.assign("/");
    }
    return Promise.reject(error);
  },
);

export const errorMessage = (error, fallback = "Something went wrong") =>
  (error.response && error.response.data && error.response.data.message) || fallback;
