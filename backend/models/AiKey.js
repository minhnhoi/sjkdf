const mongoose = require('mongoose');
const { encrypt, decrypt } = require('../utils/encryption');

/**
 * AiKey — 1 khoá API của user cho 1 provider (gpt|gemini|lovable|...).
 * Nhiều khoá thuộc cùng provider tạo thành 1 "list" và được dùng theo `order`
 * để failover khi hết quota / rate-limit.
 */
const AiKeySchema = new mongoose.Schema(
  {
    userId:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    provider: { type: String, required: true, index: true, enum: ['gpt', 'gemini', 'lovable', 'openrouter', 'anthropic', 'custom'] },
    label:    { type: String, required: true, trim: true, maxlength: 80 },
    model:    { type: String, trim: true, default: '' },   // model mặc định khi dùng key này
    baseUrl:  { type: String, trim: true, default: '' },   // dùng cho provider "custom"
    keyEnc:   { type: String, required: true },            // AES-256-CBC(iv:ciphertext)
    enabled:  { type: Boolean, default: true },
    order:    { type: Number, default: 0 },                // thứ tự trong list của provider
    // Trạng thái quota cache lại từ lần check gần nhất
    status:      { type: String, enum: ['unknown', 'ok', 'quota_exceeded', 'invalid', 'error'], default: 'unknown' },
    statusNote:  { type: String, default: '' },
    quotaInfo:   { type: mongoose.Schema.Types.Mixed, default: null }, // free-form JSON provider trả về
    lastCheckedAt:  { type: Date, default: null },
    // Auto-cooldown khi provider trả 429/insufficient_quota
    cooldownUntil:  { type: Date, default: null },
    lastUsedAt:     { type: Date, default: null },
    failCount:      { type: Number, default: 0 },
  },
  { timestamps: true },
);

AiKeySchema.methods.setKey = function setKey(rawKey) {
  this.keyEnc = encrypt(String(rawKey || ''));
};
AiKeySchema.methods.getKey = function getKey() {
  return decrypt(this.keyEnc || '');
};
AiKeySchema.methods.maskedKey = function maskedKey() {
  const k = this.getKey();
  if (!k) return '';
  if (k.length <= 8) return `${k[0] || '*'}***`;
  return `${k.slice(0, 4)}••••${k.slice(-4)}`;
};

AiKeySchema.methods.toClientJSON = function toClientJSON() {
  return {
    id: this._id.toString(),
    provider: this.provider,
    label: this.label,
    model: this.model,
    baseUrl: this.baseUrl,
    enabled: this.enabled,
    order: this.order,
    status: this.status,
    statusNote: this.statusNote,
    quotaInfo: this.quotaInfo,
    lastCheckedAt: this.lastCheckedAt,
    cooldownUntil: this.cooldownUntil,
    masked: this.maskedKey(),
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model('AiKey', AiKeySchema);
