const mongoose = require('mongoose');

/**
 * Message / Post model
 * - channel='broadcast' + parentId=null   → Bài đăng của admin
 * - channel='broadcast' + parentId=<id>   → Bình luận / phản hồi
 * - channel='direct'                       → Chat 1-1
 *
 * Anti-bloat MongoDB:
 * - `images` giới hạn 6 phần tử, mỗi ảnh đã được nén client-side về <=250KB
 * - `seenBy` cap 200 ObjectId (nếu vượt chỉ tăng `seenCount`)
 * - `expiresAt` + TTL index tự xoá tin nhắn cũ (mặc định 90 ngày cho broadcast
 *   không ghim, 180 ngày cho direct; pinned & system → không set expiresAt)
 * - `deleted=true` → xoá mềm sau 30 ngày qua TTL
 */
const reactionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    emoji: { type: String, required: true, maxlength: 8 },
  },
  { _id: false, timestamps: false }
);

const TAG_ENUM = ['info', 'urgent', 'maintenance', 'update', 'promotion', null];

const messageSchema = new mongoose.Schema(
  {
    channel: { type: String, enum: ['broadcast', 'direct', 'group'], required: true, index: true },
    threadUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    fromUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    fromRole: { type: String, enum: ['admin', 'user', 'system'], default: 'user' },
    fromName: { type: String, default: '' },
    body: { type: String, default: '', trim: true, maxlength: 6000 },
    // legacy 1 ảnh; giữ để tương thích
    imageUrl: { type: String, default: '', maxlength: 300 * 1024 },
    // mới: nhiều ảnh (mỗi ảnh dataURL webp/jpeg đã nén)
    images: {
      type: [{ type: String, maxlength: 300 * 1024 }],
      default: [],
      validate: [(v) => (v || []).length <= 6, 'Tối đa 6 ảnh'],
    },
    // Attachments Cloudinary (image/gif/video/gift). Chỉ lưu URL nên nhẹ.
    attachments: {
      type: [
        new mongoose.Schema(
          {
            url: { type: String, required: true, maxlength: 2048 },
            publicId: { type: String, default: '', maxlength: 300 },
            bucketId: { type: mongoose.Schema.Types.ObjectId, ref: 'CloudinaryBucket', default: null },
            bucketIndex: { type: Number, default: 0 },
            type: { type: String, enum: ['image', 'gif', 'video', 'gift'], default: 'image' },
            width: { type: Number, default: 0 },
            height: { type: Number, default: 0 },
            bytes: { type: Number, default: 0 },
          },
          { _id: false }
        ),
      ],
      default: [],
      validate: [(v) => (v || []).length <= 6, 'Tối đa 6 tệp đính kèm'],
    },
    // ID của gift động preset (client render bằng library — không cần URL).
    giftId: { type: String, default: '', maxlength: 60 },
    iconEmoji: { type: String, default: '', maxlength: 8 },
    kind: { type: String, enum: ['user', 'system'], default: 'user' },
    systemMeta: { type: mongoose.Schema.Types.Mixed, default: null },
    readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],

    // Feed
    parentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Message', default: null, index: true },
    replyToId: { type: mongoose.Schema.Types.ObjectId, ref: 'Message', default: null },
    mentions: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    reactions: { type: [reactionSchema], default: [] },

    // Tag (chip màu)
    tag: { type: String, enum: TAG_ENUM, default: null },
    // Ghim (chỉ áp dụng cho bài đăng broadcast gốc)
    pinned: { type: Boolean, default: false, index: true },

    // Seen (đếm view)
    seenBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    seenCount: { type: Number, default: 0 },

    // Edit
    editedAt: { type: Date, default: null },

    // Soft-delete + auto hard delete
    deleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    // TTL retention
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true }
);

messageSchema.index({ channel: 1, createdAt: -1 });
messageSchema.index({ channel: 1, threadUserId: 1, createdAt: -1 });
messageSchema.index({ channel: 1, parentId: 1, createdAt: 1 });
messageSchema.index({ channel: 1, pinned: -1, createdAt: -1 });
// TTL: MongoDB sẽ tự xoá document khi hiện tại > expiresAt
messageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// Helpers static
messageSchema.statics.TAGS = TAG_ENUM.filter(Boolean);

module.exports = mongoose.model('Message', messageSchema);
