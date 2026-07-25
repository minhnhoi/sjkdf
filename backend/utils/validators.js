const { body, validationResult } = require('express-validator');

const runValidation = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, errors: errors.array().map(e => e.msg) });
  }
  next();
};

// ---------------- Gmail canonical email policy ----------------
// Chỉ chấp nhận mail @gmail.com CHUẨN:
//  - Chặn "dot trick"    : a.b.c@gmail.com  (Gmail coi = abc@gmail.com)
//  - Chặn "plus trick"   : abc+alias@gmail.com
//  - Không phân biệt hoa/thường
//  - Local part: chỉ [a-z0-9] và độ dài 6..30 (theo quy định Gmail)
// Trả về message rõ ràng để FE hiển thị.
const GMAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com']);

function assertCanonicalGmail(raw) {
  const value = String(raw || '').trim().toLowerCase();
  const at = value.lastIndexOf('@');
  if (at < 1) throw new Error('Email không hợp lệ.');
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);

  if (!GMAIL_DOMAINS.has(domain)) {
    throw new Error('Chỉ chấp nhận email @gmail.com. Vui lòng dùng đúng mail chuẩn.');
  }
  if (local.includes('+')) {
    throw new Error('Admin đã chặn trick dấu cộng (+alias) này. Vui lòng sử dụng đúng mail chuẩn.');
  }
  if (local.includes('.')) {
    throw new Error('Admin đã chặn trick dot này. Vui lòng sử dụng đúng mail chuẩn (không dùng dấu chấm trong tên).');
  }
  if (!/^[a-z0-9]+$/.test(local)) {
    throw new Error('Email không hợp lệ. Tên Gmail chỉ được chứa chữ và số.');
  }
  if (local.length < 6 || local.length > 30) {
    throw new Error('Email Gmail phải có 6–30 ký tự phần tên.');
  }
  return true;
}

// Dùng cho các endpoint đăng ký / khởi tạo tài khoản mới:
// bắt buộc canonical Gmail.
const emailCanonicalGmail = body('email')
  .isString().withMessage('Email không hợp lệ').bail()
  .customSanitizer((v) => String(v || '').trim().toLowerCase())
  .custom((v) => assertCanonicalGmail(v))
  // Không dùng normalizeEmail() vì nó tự strip dot / plus khiến logic chống
  // trick vô nghĩa. Ta đã tự canonicalize ở trên.
  ;

// Dùng cho login/verify/reset: user đã đăng ký rồi nên chỉ cần email hợp lệ,
// vẫn ép lowercase + trim để khớp bản ghi trong DB. Không strip dot/plus.
const emailLoose = body('email')
  .isEmail().withMessage('Email không hợp lệ').bail()
  .customSanitizer((v) => String(v || '').trim().toLowerCase());

const validateRegister = [
  emailCanonicalGmail,
  body('password').isLength({ min: 6 }).withMessage('Mật khẩu phải chứa ít nhất 6 ký tự'),
  body('displayName').notEmpty().withMessage('Tên hiển thị không được bỏ trống').trim(),
  runValidation,
];

const validateLogin = [
  emailLoose,
  body('password').notEmpty().withMessage('Mật khẩu không được bỏ trống'),
  runValidation,
];

const validateVerifyOtp = [
  emailLoose,
  body('code').isLength({ min: 6, max: 6 }).withMessage('Mã OTP phải gồm 6 chữ số'),
  runValidation,
];

const validateResetRequest = [
  emailLoose,
  runValidation,
];

const validateResetSubmit = [
  emailLoose,
  // code hoặc resetTicket — controller sẽ kiểm tra thêm.
  body('code').optional().isLength({ min: 6, max: 6 }).withMessage('Mã OTP phải gồm 6 chữ số'),
  body('resetTicket').optional().isString().withMessage('Reset ticket không hợp lệ'),
  body('newPassword').isLength({ min: 6 }).withMessage('Mật khẩu mới phải chứa ít nhất 6 ký tự'),
  runValidation,
];

module.exports = {
  validateRegister,
  validateLogin,
  validateVerifyOtp,
  validateResetRequest,
  validateResetSubmit,
  assertCanonicalGmail,
};

