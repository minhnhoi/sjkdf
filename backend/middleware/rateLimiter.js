const rateLimit = require('express-rate-limit');

// Explicit IP key generator that is IPv6-safe.
const ipKey = (req) => {
  const ip = req.ip || req.connection?.remoteAddress || '';
  if (ip.includes(':')) return ip.split(':').slice(0, 4).join(':') + '::/64';
  return ip;
};

// Key by authenticated user id if present, fallback to IP. Dùng cho các
// endpoint đã protect (access-requests) để tránh 1 user spam bằng nhiều tab.
const userOrIpKey = (req) => {
  const uid = req.user && (req.user._id || req.user.id);
  if (uid) return `u:${uid}`;
  return `ip:${ipKey(req)}`;
};

const commonOpts = {
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: ipKey,
  validate: false,
};

// ------------------------------------------------------------------
// AUTH LIMITERS
// ------------------------------------------------------------------
const authLimiter = rateLimit({
  ...commonOpts,
  windowMs: 15 * 60 * 1000,
  max: 60, // siết từ 100 → 60 requests/IP/15p cho toàn cụm /auth
  message: { success: false, message: 'Quá nhiều yêu cầu từ IP này, vui lòng thử lại sau 15 phút' },
});

// Login: rất nghiêm để chống brute-force mật khẩu.
const loginLimiter = rateLimit({
  ...commonOpts,
  windowMs: 15 * 60 * 1000,
  max: 8, // 8 lần login/IP/15 phút (kết hợp captcha sau 3 sai + khoá account 15p sau 5 sai)
  message: {
    success: false,
    code: 'RATE_LIMITED',
    message: 'Quá nhiều lần đăng nhập từ IP này. Thử lại sau 15 phút.',
  },
});

// Verify OTP: 20/IP/15p, còn giới hạn attempts/token trong DB.
const otpVerifyLimiter = rateLimit({
  ...commonOpts,
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { success: false, message: 'Quá nhiều lần xác thực OTP từ IP này. Thử lại sau 15 phút.' },
});

// Forgot-password + resend-otp: rất dễ bị lạm dụng để spam email → siết mạnh.
const passwordResetLimiter = rateLimit({
  ...commonOpts,
  windowMs: 60 * 60 * 1000, // 1 giờ
  max: 5, // 5 yêu cầu reset/IP/giờ
  message: { success: false, message: 'Đã yêu cầu đặt lại mật khẩu quá nhiều lần. Thử lại sau 1 giờ.' },
});

const otpResendLimiter = rateLimit({
  ...commonOpts,
  windowMs: 10 * 60 * 1000,
  max: 6,
  message: { success: false, message: 'Yêu cầu gửi lại OTP quá nhiều lần. Thử lại sau ít phút.' },
});

// ------------------------------------------------------------------
// ACCESS REQUESTS LIMITERS
// ------------------------------------------------------------------
// Cluster-level: chống flood mọi endpoint access-requests từ 1 IP.
const accessRequestClusterLimiter = rateLimit({
  ...commonOpts,
  windowMs: 60 * 1000,
  max: 60, // 60 req/IP/phút cho toàn /access-requests
  message: { success: false, message: 'Quá nhiều thao tác lên yêu cầu quyền truy cập, vui lòng chậm lại.' },
});

// Create-specific: giới hạn số lần TẠO request/user/giờ để tránh spam admin.
const accessRequestCreateLimiter = rateLimit({
  ...commonOpts,
  keyGenerator: userOrIpKey,
  windowMs: 60 * 60 * 1000,
  max: 20, // 20 yêu cầu tạo/user/giờ
  message: {
    success: false,
    code: 'RATE_LIMITED',
    message: 'Bạn đã tạo quá nhiều yêu cầu truy cập trong 1 giờ. Vui lòng chờ và thử lại.',
  },
});

// Bulk review: chỉ admin, nhưng vẫn giới hạn.
const accessRequestBulkLimiter = rateLimit({
  ...commonOpts,
  keyGenerator: userOrIpKey,
  windowMs: 60 * 1000,
  max: 10,
  message: { success: false, message: 'Bulk review quá nhanh, chờ 1 phút.' },
});

// ------------------------------------------------------------------
// IMAP
// ------------------------------------------------------------------
const imapLimiter = rateLimit({
  ...commonOpts,
  windowMs: 60 * 1000,
  max: 30,
  message: { success: false, message: 'Quá nhiều yêu cầu IMAP, thử lại sau 1 phút' },
});

module.exports = {
  authLimiter,
  loginLimiter,
  otpVerifyLimiter,
  passwordResetLimiter,
  otpResendLimiter,
  accessRequestClusterLimiter,
  accessRequestCreateLimiter,
  accessRequestBulkLimiter,
  imapLimiter,
};
