const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// Sinh publicId 18 chữ số (chữ số đầu 1-9 để đảm bảo đủ 18 ký tự).
const generatePublicId = () => {
  let s = String(Math.floor(Math.random() * 9) + 1); // 1..9
  for (let i = 0; i < 17; i++) s += String(Math.floor(Math.random() * 10));
  return s;
};

const userSchema = new mongoose.Schema({
  // ID công khai 18 chữ số — dùng cho hiển thị / tra cứu / liên kết hồ sơ.
  publicId: {
    type: String,
    unique: true,
    index: true,
    sparse: true,
    match: /^\d{18}$/,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  password: {
    type: String,
    required: false,   // OAuth users không có password local
    select: false
  },
  // OAuth provider linking (google | facebook | apple). Null nếu là tài khoản local.
  provider: { type: String, enum: ['google', 'facebook', 'apple', null], default: null, index: true },
  providerId: { type: String, default: null, index: true },
  displayName: {
    type: String,
    required: true,
    trim: true
  },
  role: {
    type: String,
    enum: ['admin', 'moderator', 'user'],
    default: 'user'
  },
  // Danh sách serviceId mà moderator được phép "xem all" (bỏ qua isLocked).
  // Chỉ có ý nghĩa khi role === 'moderator'. Admin luôn xem all.
  moderatorScopes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Service', default: [] }],
  avatar: {
    type: String,
    default: ''
  },
  isActive: {
    type: Boolean,
    default: true
  },
  // Lí do khoá tài khoản (admin nhập). Hiển thị cho người dùng khi đăng nhập.
  lockReason: { type: String, default: '' },
  lockedAt: { type: Date, default: null },
  language: {
    type: String,
    enum: ['en', 'vi', 'zh', 'ko'],
    default: 'vi'
  },
  theme: {
    type: String,
    enum: ['light', 'dark'],
    default: 'light'
  },
  lastLogin: {
    type: Date
  },
  // Quyền bổ sung do admin cấp. Admin luôn có toàn bộ quyền không phụ thuộc vào đây.
  permissions: {
    canUseProjects: { type: Boolean, default: false },
  },
  failedLoginAttempts: { type: Number, default: 0 },
  lockedUntil: { type: Date, default: null },
  lastLoginIp: { type: String, default: '' },
  // Cảnh cáo & ban tạm thời do admin đưa ra
  warnCount: { type: Number, default: 0 },
  bannedUntil: { type: Date, default: null },
  bannedReason: { type: String, default: '' },
  refreshTokens: [{
    token: { type: String, required: true },
    expiresAt: { type: Date, required: true }
  }]
}, {
  timestamps: true
});

// Pre-save: hash password + tự sinh publicId nếu thiếu (unique 18 chữ số).
userSchema.pre('save', async function (next) {
  try {
    if (!this.publicId) {
      const Model = this.constructor;
      for (let i = 0; i < 8; i++) {
        const candidate = generatePublicId();
        // eslint-disable-next-line no-await-in-loop
        const dup = await Model.exists({ publicId: candidate });
        if (!dup) { this.publicId = candidate; break; }
      }
    }
    if (this.isModified('password') && this.password) {
      const salt = await bcrypt.genSalt(12);
      this.password = await bcrypt.hash(this.password, salt);
    }
    next();
  } catch (err) {
    next(err);
  }
});

// Compare password
userSchema.methods.comparePassword = async function (candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

// Backfill publicId cho tài khoản cũ chưa có (gọi 1 lần khi khởi động server).
userSchema.statics.backfillPublicIds = async function () {
  const cursor = this.find({ $or: [{ publicId: { $exists: false } }, { publicId: null }, { publicId: '' }] }).cursor();
  let count = 0;
  // eslint-disable-next-line no-restricted-syntax
  for await (const u of cursor) {
    for (let i = 0; i < 8; i++) {
      const candidate = generatePublicId();
      // eslint-disable-next-line no-await-in-loop
      const dup = await this.exists({ publicId: candidate });
      if (!dup) {
        u.publicId = candidate;
        // eslint-disable-next-line no-await-in-loop
        await u.save();
        count++;
        break;
      }
    }
  }
  return count;
};

module.exports = mongoose.model('User', userSchema);

