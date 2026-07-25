const mongoose = require('mongoose');

// Yêu cầu quyền quản trị (admin-scoped) cho 1 service PUBLIC cụ thể.
// Khi được duyệt: user có thể xem/thêm/sửa/xoá tài khoản trong đúng service đó,
// KHÔNG có quyền admin toàn hệ thống — mọi API khác vẫn 403.
const serviceAccessRequestSchema = new mongoose.Schema({
  requesterId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  serviceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Service',
    required: true,
    index: true,
  },
  reason: { type: String, default: '', trim: true, maxlength: 500 },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'revoked'],
    default: 'pending',
    index: true,
  },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: { type: Date },
  reviewNote: { type: String, default: '' },
}, { timestamps: true });

// Ràng buộc: mỗi user chỉ có 1 record đang pending/approved trên 1 service.
serviceAccessRequestSchema.index(
  { requesterId: 1, serviceId: 1, status: 1 },
  { partialFilterExpression: { status: { $in: ['pending', 'approved'] } } }
);

module.exports = mongoose.model('ServiceAccessRequest', serviceAccessRequestSchema);
