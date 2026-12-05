// Central place for configuration read from environment variables.
// Values are read on access so tests can set process.env before using them.

function list(value) {
  return (value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

module.exports = {
  get port() {
    return Number(process.env.PORT) || 5000;
  },
  get mongoUrl() {
    return process.env.MONGO_URL;
  },
  get jwtSecret() {
    return process.env.JWT_SECRET;
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
  // Comma-separated list of allowed browser origins. Empty means any origin
  // (the previous behaviour); set it in production.
  get corsOrigins() {
    return list(process.env.CORS_ORIGIN);
  },
  // Number of reverse proxies in front of the app (e.g. DigitalOcean App
  // Platform). Needed so rate limiting sees the real client IP.
  get trustProxy() {
    const value = process.env.TRUST_PROXY;
    if (value === undefined || value === "") return 1;
    if (value === "true" || value === "false") return value === "true";
    return Number(value);
  },
  get authRateLimit() {
    return Number(process.env.AUTH_RATE_LIMIT) || 20;
  },
  get agoraAppId() {
    return process.env.AGORA_APP_ID;
  },
  get agoraAppCertificate() {
    return process.env.AGORA_APP_CERTIFICATE;
  },
};
