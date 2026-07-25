const mongoose = require('mongoose');

/**
 * AiConfig — cấu hình AI cho Bee của từng user.
 * activeProvider: provider nào đang được Bee dùng (gpt|gemini|lovable|...).
 * providerModel : override model cho provider đang active (nếu để trống thì
 *                 dùng field `model` trên từng AiKey, rồi tới default provider).
 */
const AiConfigSchema = new mongoose.Schema(
  {
    userId:         { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    activeProvider: { type: String, default: 'lovable' },
    providerModel:  { type: String, default: '' },
    // Bật/tắt auto-failover sang key khác trong CÙNG provider khi 429/insufficient_quota
    autoFailover:   { type: Boolean, default: true },
  },
  { timestamps: true },
);

module.exports = mongoose.model('AiConfig', AiConfigSchema);
