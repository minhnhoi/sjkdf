/**
 * Anti brute-force CAPTCHA + failed-attempt tracker (in-memory, stateless token).
 *
 * - Captcha tokens are self-contained HMAC-signed strings (no DB needed):
 *     base64url(payload).base64url(hmac)
 *   payload = { q: "7 + 5", a: "12", exp: <ms>, nonce }
 * - Failed-attempt tracker groups by (ip + identifier) with sliding window TTL.
 *   After FAIL_THRESHOLD misses, subsequent attempts must include a valid captcha.
 */
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');

const SECRET = process.env.CAPTCHA_SECRET || process.env.JWT_SECRET || 'dev-captcha-secret';
const TTL_MS = 5 * 60 * 1000; // captcha valid 5 min
const FAIL_THRESHOLD = Number(process.env.CAPTCHA_FAIL_THRESHOLD || 3);
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const USED_TOKENS_MAX = 5000;

const failMap = new Map(); // key -> { count, first, expires }
const usedTokens = new Set(); // captcha tokens already consumed (one-shot)

const b64u = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uDecode = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const hmac = (data) => crypto.createHmac('sha256', SECRET).update(data).digest();
const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(a, b);

function keyFor(req, identifier) {
  const ip = (req.ip || req.connection?.remoteAddress || '').split(',')[0].trim();
  const id = String(identifier || '').toLowerCase().trim();
  return `${ip}|${id}`;
}

function getFailCount(req, identifier) {
  const k = keyFor(req, identifier);
  const rec = failMap.get(k);
  if (!rec) return 0;
  if (rec.expires < Date.now()) { failMap.delete(k); return 0; }
  return rec.count;
}

function noteFailure(req, identifier) {
  const k = keyFor(req, identifier);
  const now = Date.now();
  const rec = failMap.get(k);
  if (!rec || rec.expires < now) {
    failMap.set(k, { count: 1, first: now, expires: now + FAIL_WINDOW_MS });
    return 1;
  }
  rec.count += 1;
  rec.expires = now + FAIL_WINDOW_MS;
  return rec.count;
}

function clearFailures(req, identifier) {
  failMap.delete(keyFor(req, identifier));
}

function isCaptchaRequired(req, identifier) {
  return getFailCount(req, identifier) >= FAIL_THRESHOLD;
}

// --- Token generation ---
function generateChallenge() {
  const ops = [
    () => { const a = 3 + Math.floor(Math.random() * 9); const b = 2 + Math.floor(Math.random() * 8); return { q: `${a} + ${b}`, a: String(a + b) }; },
    () => { const a = 8 + Math.floor(Math.random() * 12); const b = 1 + Math.floor(Math.random() * (a - 1)); return { q: `${a} − ${b}`, a: String(a - b) }; },
    () => { const a = 2 + Math.floor(Math.random() * 8); const b = 2 + Math.floor(Math.random() * 6); return { q: `${a} × ${b}`, a: String(a * b) }; },
  ];
  return ops[Math.floor(Math.random() * ops.length)]();
}

function issueCaptcha() {
  const { q, a } = generateChallenge();
  const payload = { q, a, exp: Date.now() + TTL_MS, n: crypto.randomBytes(8).toString('hex') };
  const p = b64u(JSON.stringify(payload));
  const sig = b64u(hmac(p));
  return { token: `${p}.${sig}`, question: q, expiresIn: Math.floor(TTL_MS / 1000) };
}

function verifyCaptcha(token, answer) {
  if (typeof token !== 'string' || typeof answer !== 'string') return { ok: false, reason: 'MISSING' };
  const [p, sig] = token.split('.');
  if (!p || !sig) return { ok: false, reason: 'MALFORMED' };
  let sigBuf, expected;
  try {
    sigBuf = b64uDecode(sig);
    expected = hmac(p);
  } catch { return { ok: false, reason: 'MALFORMED' }; }
  if (!safeEq(sigBuf, expected)) return { ok: false, reason: 'BAD_SIGNATURE' };
  let payload;
  try { payload = JSON.parse(b64uDecode(p).toString('utf8')); } catch { return { ok: false, reason: 'MALFORMED' }; }
  if (!payload || typeof payload.a !== 'string' || typeof payload.exp !== 'number') return { ok: false, reason: 'MALFORMED' };
  if (payload.exp < Date.now()) return { ok: false, reason: 'EXPIRED' };
  if (usedTokens.has(token)) return { ok: false, reason: 'REUSED' };
  if (String(answer).trim() !== payload.a) return { ok: false, reason: 'WRONG' };
  // Mark one-shot
  usedTokens.add(token);
  if (usedTokens.size > USED_TOKENS_MAX) {
    // Simple pruning — clear half the set (order is insertion; we drop oldest via iteration)
    let toDrop = Math.floor(USED_TOKENS_MAX / 2);
    for (const t of usedTokens) { usedTokens.delete(t); if (--toDrop <= 0) break; }
  }
  return { ok: true };
}

// Per-IP rate limit on captcha issuance to prevent abuse.
const captchaIssueLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  message: { success: false, message: 'Yêu cầu captcha quá nhiều, vui lòng chờ vài phút.' },
});

// Periodic cleanup
setInterval(() => {
  const now = Date.now();
  for (const [k, rec] of failMap.entries()) if (rec.expires < now) failMap.delete(k);
}, 5 * 60 * 1000).unref?.();

module.exports = {
  FAIL_THRESHOLD,
  isCaptchaRequired,
  getFailCount,
  noteFailure,
  clearFailures,
  issueCaptcha,
  verifyCaptcha,
  captchaIssueLimiter,
};
