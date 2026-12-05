// Central place for configuration read from environment variables.
// Values are read on access so tests can set process.env before using them.

function list(value) {
  return (value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

const DEFAULT_STUN_URLS = ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"];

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
  // Video calls are peer-to-peer WebRTC. STUN lets browsers discover their
  // public address; Google's free servers are used unless STUN_URLS is set.
  get stunUrls() {
    const urls = list(process.env.STUN_URLS);
    return urls.length ? urls : DEFAULT_STUN_URLS;
  },
  // TURN relays media when a direct connection is impossible (strict NATs,
  // corporate firewalls). Comma-separated turn:/turns: URLs of a coturn
  // server configured with `use-auth-secret`; TURN_SECRET is its
  // `static-auth-secret`.
  get turnUrls() {
    return list(process.env.TURN_URLS);
  },
  get turnSecret() {
    return (process.env.TURN_SECRET || "").trim();
  },
  // Lifetime of issued TURN credentials. coturn checks it on allocation
  // refreshes too, so it must outlast the longest call.
  get turnTtl() {
    const value = process.env.TURN_TTL;
    if (value === undefined || value.trim() === "") return 86400;
    return positiveInt("TURN_TTL", value);
  },
};
