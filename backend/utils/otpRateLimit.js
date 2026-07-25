// Per-email OTP issuance rate limit + cooldown.
// - Cooldown: min interval between two issue attempts for same (email, purpose).
// - Max issuances trong 1 giờ để tránh spam.
const COOLDOWN_MS = Number(process.env.OTP_RESEND_COOLDOWN_SECONDS || 60) * 1000;
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = Number(process.env.OTP_MAX_PER_HOUR || 5);

const store = new Map(); // key -> { lastAt, timestamps: [] }

function keyOf(email, purpose) {
  return `${String(email || '').toLowerCase()}::${purpose}`;
}

function check(email, purpose) {
  const key = keyOf(email, purpose);
  const now = Date.now();
  const entry = store.get(key) || { lastAt: 0, timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => now - t < WINDOW_MS);

  if (entry.lastAt && now - entry.lastAt < COOLDOWN_MS) {
    const retryAfter = Math.ceil((COOLDOWN_MS - (now - entry.lastAt)) / 1000);
    const err = new Error(`Vui lòng đợi ${retryAfter}s trước khi yêu cầu mã OTP mới.`);
    err.status = 429;
    err.retryAfter = retryAfter;
    throw err;
  }
  if (entry.timestamps.length >= MAX_PER_WINDOW) {
    const err = new Error(`Bạn đã yêu cầu OTP quá nhiều lần. Vui lòng thử lại sau ít phút.`);
    err.status = 429;
    err.retryAfter = 60;
    throw err;
  }
  return entry;
}

function record(email, purpose) {
  const key = keyOf(email, purpose);
  const now = Date.now();
  const entry = store.get(key) || { lastAt: 0, timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => now - t < WINDOW_MS);
  entry.timestamps.push(now);
  entry.lastAt = now;
  store.set(key, entry);
}

module.exports = {
  checkOtpQuota: check,
  recordOtpIssue: record,
  OTP_RESEND_COOLDOWN_SECONDS: Math.floor(COOLDOWN_MS / 1000),
};
