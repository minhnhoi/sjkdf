const mongoose = require('mongoose');

/**
 * MusicState — lưu trạng thái playlist nhạc.
 * - scope = 'lobby'  => playlist chung ở sảnh chờ (chưa đăng nhập), chỉ admin sửa.
 * - scope = <userId> => playlist riêng của từng user (dùng chuỗi ObjectId).
 * data giữ nguyên shape client đã tự sinh (tracks, categories, mode, volume,
 * playbackRate, currentId...) để không phải ép schema chặt theo UI.
 */
const musicStateSchema = new mongoose.Schema({
  scope: { type: String, required: true, unique: true, index: true },
  data:  { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true, minimize: false });

module.exports = mongoose.model('MusicState', musicStateSchema);
