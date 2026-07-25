const mongoose = require('mongoose');

const serviceSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  description: {
    type: String,
    trim: true
  },
  icon: {
    type: String,
    default: 'FiGlobe'
  },
  color: {
    type: String,
    default: '#6C63FF'
  },
  fields: [{
    fieldKey: { type: String, required: true }, // e.g. 'username', 'password', 'otp_mail'
    fieldLabel: { type: String, required: true }, // e.g. 'Tài khoản', 'Mật khẩu', 'Mail OTP'
    fieldType: { type: String, enum: ['text', 'password', 'email', 'textarea', 'number', 'url', 'date', 'api_key', 'phone'], default: 'text' },
    isEnabled: { type: Boolean, default: true },
    // Đánh dấu trường bắt buộc. Trước đây thiếu field này nên khi bật/tắt
    // ở modal Sửa dịch vụ sẽ không được lưu, dẫn tới UI luôn hiển thị sai.
    required: { type: Boolean, default: false },
    placeholder: { type: String, default: '' },
    order: { type: Number, default: 0 }
  }],
  settings: {
    smtpHost: { type: String, default: '' },
    smtpPort: { type: Number, default: 587 },
    smtpUser: { type: String, default: '' },
    smtpPass: { type: String, default: '' }, // Encrypted
    mailFromName: { type: String, default: '' }, // Display name shown to recipients
    // OTP / Mail behaviour for this service
    otpTtlMinutes: { type: Number, default: 10 }, // how long a fetched OTP stays valid (minutes)
    otpMaxScan: { type: Number, default: 15 },    // how many recent mails to scan when looking for an OTP
    otpAutoLatest: { type: Boolean, default: true }, // always grab the newest matching OTP
    // Feature toggles: show/hide the Get OTP & Get Mail buttons on account cards
    otpEnabled: { type: Boolean, default: true },
    mailEnabled: { type: Boolean, default: true },
    // Toggles cho các trường lọc trong bảng cấu hình IMAP của từng account.
    // - otpAllowedSendersEnabled: hiển thị & áp dụng lọc "Email gửi OTP được phép".
    //   Nếu tắt -> ẩn field và cho phép mọi địa chỉ gửi.
    // - otpConditionalEmailEnabled: hiển thị & áp dụng lọc "Email điều kiện"
    //   (kiểm tra người nhận - hữu ích cho trick dot/plus của Gmail).
    //   Nếu tắt -> ẩn field và cho phép mọi người nhận.
    otpAllowedSendersEnabled: { type: Boolean, default: true },
    otpConditionalEmailEnabled: { type: Boolean, default: false },
    // Bật tính năng Get 2FA cho các account trong dịch vụ. Mặc định TẮT để
    // tương thích ngược. Khi tắt: nút Get 2FA và mục cấu hình 2FA trong IMAP
    // modal bị ẩn hoàn toàn, mọi request /twofa/* trả 400.
    twofaEnabled: { type: Boolean, default: false }
  },
  // Khóa danh mục: khi true, chỉ admin mới xem/truy cập được. User thường
  // sẽ không thấy service này ở dashboard và mọi request tới service/accounts
  // của nó đều bị 403 để tránh bypass bằng URL trực tiếp.
  isLocked: {
    type: Boolean,
    default: false,
    index: true
  },
  // PUBLIC: khi bật, mọi user đăng nhập đều VÀO XEM được toàn bộ thông tin
  // trong danh mục (không cần xin quyền theo từng field). Muốn có quyền
  // quản trị (thêm/sửa/xoá tài khoản) phải bấm "Mở khoá quyền quản trị" và
  // được admin duyệt — quyền này CHỈ áp cho service này, cấm truy cập API khác.
  isPublic: {
    type: Boolean,
    default: false,
    index: true,
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('Service', serviceSchema);
