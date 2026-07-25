const mongoose = require('mongoose');

const accountSchema = new mongoose.Schema({
  serviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true, index: true },
  label: { type: String, required: true, trim: true },
  identifier: { type: String, trim: true, lowercase: true, default: '', index: true },
  data: [{
    fieldKey: { type: String, required: true },
    value: { type: String, required: true },
  }],
  notes: { type: String, default: '' },
  status: { type: String, enum: ['active', 'inactive', 'suspended'], default: 'active' },
  imap: {
    host: { type: String, default: '' },
    port: { type: Number, default: 993 },
    secure: { type: Boolean, default: true },
    user: { type: String, default: '' },
    passwordEnc: { type: String, default: '' },
    otpAllowedSenders: [{ type: String, trim: true, lowercase: true }],
    // "Email điều kiện" - danh sách địa chỉ NGƯỜI NHẬN dùng để lọc OTP.
    // So khớp sau khi normalize (bỏ +tag; với Gmail bỏ luôn dấu chấm ở local-part).
    // Ví dụ: đặt "abc@gmail.com" sẽ khớp cả "a.bc+001@gmail.com".
    otpConditionalEmails: [{ type: String, trim: true, lowercase: true }],
    configured: { type: Boolean, default: false },
    lastStatus: { type: String, enum: ['idle','ok','fail'], default: 'idle' },
    lastCheckedAt: { type: Date, default: null },
    lastError: { type: String, default: '' },
  },
  // 2FA (TOTP - RFC 6238) độc lập với OTP qua mail. Secret base32 được mã hoá
  // trước khi lưu, chỉ hiển thị "configured / label" ra client. Mã 6 số 30s
  // được sinh trực tiếp trên server khi user bấm "Get 2FA".
  twofa: {
    secretEnc: { type: String, default: '' },
    label:     { type: String, default: '' },
    configured:{ type: Boolean, default: false },
  },
  otpCache: {
    code: { type: String, default: '' },
    from: { type: String, default: '' },
    subject: { type: String, default: '' },
    receivedAt: { type: Date },
    fetchedAt: { type: Date },
  },
  // Ownership claim: khi user bấm "Done" sau khi nhận OTP thành công,
  // account này bị "khóa" cho user đó — user khác không thao tác được nữa
  // (nhưng vẫn nhìn thấy card mờ). Owner vào /my-vault để dùng tiếp.
  claim: {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    claimedAt: { type: Date, default: null },
  },
  // Danh sách các project user đã dùng account này để làm.
  // Mỗi project thuộc về DUY NHẤT một user (userId) — private, không share cho ai khác.
  projects: [{
    name: { type: String, required: true, trim: true, maxlength: 120 },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

accountSchema.index(
  { serviceId: 1, identifier: 1 },
  {
    unique: true,
    partialFilterExpression: { identifier: { $type: 'string', $gt: '' } },
    name: 'uniq_service_identifier',
  }
);

module.exports = mongoose.model('Account', accountSchema);
