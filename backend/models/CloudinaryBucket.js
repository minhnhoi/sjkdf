const mongoose = require('mongoose');

/**
 * CloudinaryBucket — quản lý nhiều kho Cloudinary (20+ kho).
 * Backend tự luân chuyển theo `index` tăng dần, ưu tiên kho enabled=true và
 * còn dung lượng. Có health-check API để phát hiện kho die.
 */
const cloudinaryBucketSchema = new mongoose.Schema(
  {
    index: { type: Number, required: true, unique: true, min: 1 },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    cloudName: { type: String, required: true, trim: true },
    apiKey: { type: String, required: true, trim: true },
    apiSecret: { type: String, required: true, trim: true, select: false },

    capacityBytes: { type: Number, default: 25 * 1024 * 1024 * 1024 },
    usedBytes: { type: Number, default: 0 },
    fileCount: { type: Number, default: 0 },

    enabled: { type: Boolean, default: true },
    note: { type: String, default: '', maxlength: 300 },

    // Health-check
    apiStatus: { type: String, enum: ['unknown', 'alive', 'dead'], default: 'unknown' },
    apiCheckedAt: { type: Date, default: null },
    apiError: { type: String, default: '' },
    apiLatencyMs: { type: Number, default: 0 },
  },
  { timestamps: true }
);

cloudinaryBucketSchema.index({ enabled: 1, index: 1 });

cloudinaryBucketSchema.methods.remainingBytes = function remainingBytes() {
  return Math.max(0, (this.capacityBytes || 0) - (this.usedBytes || 0));
};

cloudinaryBucketSchema.methods.toClient = function toClient() {
  const o = this.toObject();
  delete o.apiSecret;
  o.remainingBytes = this.remainingBytes();
  o.usagePercent =
    this.capacityBytes > 0 ? Math.min(100, (this.usedBytes / this.capacityBytes) * 100) : 0;
  return o;
};

module.exports = mongoose.model('CloudinaryBucket', cloudinaryBucketSchema);
