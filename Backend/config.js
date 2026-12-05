// Central place for configuration read from environment variables.
// Values are read on access so tests can set process.env before using them.

function list(value) {
  return (value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

const PLACEHOLDER_SECRETS = new Set(["change-me-to-a-long-random-string", "secret", "changeme"]);

// Parses an integer setting, failing loudly on typos instead of silently
// using a value that breaks rate limiting or the listen port.
function positiveInt(name, raw, { allowZero = false } = {}) {
  const value = Number(raw.trim());
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1)) {
    throw new Error(`${name} must be a ${allowZero ? "non-negative" : "positive"} integer`);
  }
  return value;
}

module.exports = {
  get port() {
    const raw = process.env.PORT;
    if (raw === undefined || raw.trim() === "") return 5000;
    return positiveInt("PORT", raw, { allowZero: true });
  },
  get mongoUrl() {
    return process.env.MONGO_URL;
  },
  get jwtSecret() {
    return process.env.JWT_SECRET;
  },
  // Placeholder values that must never be used as the signing secret.
  get jwtSecretIsPlaceholder() {
    return PLACEHOLDER_SECRETS.has((process.env.JWT_SECRET || "").trim());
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
  // Platform). Needed so rate limiting sees the real client IP. If clients
  // can reach the app directly (no proxy), set TRUST_PROXY=0, or they can
  // pick their own rate-limit key with X-Forwarded-For.
  get trustProxy() {
    const value = process.env.TRUST_PROXY;
    if (value === undefined || value.trim() === "") return 1;
    if (value === "true" || value === "false") return value === "true";
    return positiveInt("TRUST_PROXY", value, { allowZero: true });
  },
  get authRateLimit() {
    const value = process.env.AUTH_RATE_LIMIT;
    if (value === undefined || value.trim() === "") return 20;
    return positiveInt("AUTH_RATE_LIMIT", value);
  },
  get agoraAppId() {
    return process.env.AGORA_APP_ID;
  },
  get agoraAppCertificate() {
    return process.env.AGORA_APP_CERTIFICATE;
  },
};
