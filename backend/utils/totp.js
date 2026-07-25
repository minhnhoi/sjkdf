// Minimal RFC 6238 TOTP (HOTP + time step) implementation — không cần dep ngoài.
// Dùng cho tính năng "Get 2FA" per-account. Secret là base32 (Google Authenticator style),
// khoảng thời gian mặc định 30s, mã 6 số, thuật toán HMAC-SHA1.
const crypto = require('crypto');

function base32Decode(input) {
  if (!input) return Buffer.alloc(0);
  const clean = String(input).toUpperCase().replace(/=+$/g, '').replace(/\s+/g, '').replace(/-/g, '');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) {
      const err = new Error('BAD_BASE32');
      err.code = 'BAD_BASE32';
      throw err;
    }
    bits += idx.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

function isValidBase32Secret(input) {
  try {
    const buf = base32Decode(input);
    return buf.length >= 10; // ≥80 bit — chuẩn của Google Authenticator
  } catch (_) { return false; }
}

function hotp(secretBuf, counter, digits = 6) {
  const buf = Buffer.alloc(8);
  // 64-bit big-endian counter
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', secretBuf).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin = ((hmac[offset] & 0x7f) << 24)
    | ((hmac[offset + 1] & 0xff) << 16)
    | ((hmac[offset + 2] & 0xff) << 8)
    | (hmac[offset + 3] & 0xff);
  const mod = 10 ** digits;
  return String(bin % mod).padStart(digits, '0');
}

/**
 * Tính TOTP cho một secret base32 (mặc định period 30s).
 * Trả về { code, period, epoch, remaining } — remaining là số giây còn lại của step hiện tại.
 */
function totp(secretBase32, { period = 30, digits = 6, epochMs = Date.now() } = {}) {
  const secret = base32Decode(secretBase32);
  if (!secret.length) {
    const err = new Error('EMPTY_SECRET');
    err.code = 'BAD_BASE32';
    throw err;
  }
  const epochSec = Math.floor(epochMs / 1000);
  const counter = Math.floor(epochSec / period);
  const code = hotp(secret, counter, digits);
  const remaining = period - (epochSec % period);
  return { code, period, epoch: epochSec, remaining };
}

module.exports = { totp, isValidBase32Secret };