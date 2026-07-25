const mongoose = require('mongoose');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const OTP_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;

const otpTokenSchema = new mongoose.Schema({
  email: { type: String, required: true, lowercase: true, trim: true, index: true },
  purpose: {
    type: String,
    enum: ['register', 'login_2fa', 'reset'],
    required: true,
    index: true,
  },
  codeHash: { type: String, required: true },
  // Bất kỳ payload phụ nào cần lưu tạm (ví dụ mật khẩu chờ tạo tài khoản).
  payload: { type: mongoose.Schema.Types.Mixed, default: null },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expires: 0 } }, // TTL
  consumed: { type: Boolean, default: false },
}, { timestamps: true });

function generateOtp() {
  // 6-digit numeric, cryptographically strong
  const n = crypto.randomInt(0, 1000000);
  return String(n).padStart(6, '0');
}

async function hashCode(code) {
  return bcrypt.hash(code, 10);
}

async function compareCode(code, hash) {
  return bcrypt.compare(code, hash);
}

otpTokenSchema.statics.issue = async function ({ email, purpose, payload = null, ttlMinutes = OTP_TTL_MINUTES }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  // Invalidate previous active OTPs for the same (email, purpose)
  await this.deleteMany({ email: normalizedEmail, purpose });
  const code = generateOtp();
  const codeHash = await hashCode(code);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);
  const token = await this.create({
    email: normalizedEmail,
    purpose,
    codeHash,
    payload,
    expiresAt,
  });
  return { token, code, ttlMinutes };
};

/**
 * Verify an OTP. Returns the token document on success, throws {status, message} on failure.
 * On success the token is marked consumed and returned; caller may read `payload`.
 */
otpTokenSchema.statics.verify = async function ({ email, purpose, code }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const token = await this.findOne({ email: normalizedEmail, purpose, consumed: false }).sort({ createdAt: -1 });
  if (!token) {
    const err = new Error('Mã OTP không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu mã mới.');
    err.status = 400;
    throw err;
  }
  if (token.expiresAt.getTime() < Date.now()) {
    await token.deleteOne();
    const err = new Error('Mã OTP đã hết hạn. Vui lòng yêu cầu mã mới.');
    err.status = 400;
    throw err;
  }
  if (token.attempts >= MAX_ATTEMPTS) {
    await token.deleteOne();
    const err = new Error('Bạn đã nhập sai OTP quá số lần cho phép. Vui lòng yêu cầu mã mới.');
    err.status = 429;
    throw err;
  }
  const ok = await compareCode(String(code || ''), token.codeHash);
  if (!ok) {
    token.attempts += 1;
    await token.save();
    const remaining = MAX_ATTEMPTS - token.attempts;
    const err = new Error(`Mã OTP không đúng. Còn ${Math.max(remaining, 0)} lần thử.`);
    err.status = 400;
    throw err;
  }
  token.consumed = true;
  await token.save();
  return token;
};

module.exports = mongoose.model('OtpToken', otpTokenSchema);
module.exports.OTP_TTL_MINUTES = OTP_TTL_MINUTES;
