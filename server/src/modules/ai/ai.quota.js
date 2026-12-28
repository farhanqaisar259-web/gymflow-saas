const DAILY_LIMITS = {
  gemini: 1500,
  groq: 1000,
};

let currentDay = new Date().toISOString().slice(0, 10);
const state = {
  gemini: { used: 0, exhausted: false },
  groq: { used: 0, exhausted: false },
  local: { used: 0, exhausted: false },
};

function ensureToday() {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== currentDay) {
    currentDay = today;
    state.gemini = { used: 0, exhausted: false };
    state.groq = { used: 0, exhausted: false };
    state.local = { used: 0, exhausted: false };
  }
}

function recordSuccess(providerId) {
  ensureToday();
  if (state[providerId]) {
    state[providerId].used += 1;
  }
}

function recordLimitHit(providerId) {
  ensureToday();
  if (state[providerId] && providerId !== "local") {
    state[providerId].exhausted = true;
  }
}

function isAvailable(providerId) {
  ensureToday();
  return !state[providerId]?.exhausted;
}

function providerQuota(providerId) {
  ensureToday();
  if (providerId === "local") {
    return { used: state.local.used, limit: null, remainingPct: 100, exhausted: false };
  }
  const limit = DAILY_LIMITS[providerId] || 1000;
  const entry = state[providerId] || { used: 0, exhausted: false };
  const remainingPct = entry.exhausted
    ? 0
    : Math.max(0, Math.round(((limit - entry.used) / limit) * 100));
  return { used: entry.used, limit, remainingPct, exhausted: entry.exhausted };
}

function getQuotaSnapshot() {
  return {
    gemini: providerQuota("gemini"),
    groq: providerQuota("groq"),
    local: providerQuota("local"),
  };
}

module.exports = {
  recordSuccess,
  recordLimitHit,
  isAvailable,
  getQuotaSnapshot,
};
