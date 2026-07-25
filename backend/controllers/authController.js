const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const OtpToken = require('../models/OtpToken');
const { sendOtpEmail } = require('../utils/mailer');
const { checkOtpQuota, recordOtpIssue, OTP_RESEND_COOLDOWN_SECONDS } = require('../utils/otpRateLimit');
const {
  isCaptchaRequired,
  noteFailure,
  clearFailures,
  verifyCaptcha,
  issueCaptcha,
  FAIL_THRESHOLD,
} = require('../middleware/captcha');

const ACCESS_TOKEN_EXPIRE = '15m';
const REFRESH_TOKEN_EXPIRE_DAYS = 7;

// SECURITY: bắt buộc phải có JWT secrets đủ mạnh trong ENV.
// Không được để fallback hardcoded — nếu ENV thiếu, attacker biết secret là
// forge được access/refresh token.
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET is required (>=32 chars). Refuse to start.');
}
if (!JWT_REFRESH_SECRET || JWT_REFRESH_SECRET.length < 32) {
  throw new Error('JWT_REFRESH_SECRET is required (>=32 chars). Refuse to start.');
}
if (JWT_SECRET === JWT_REFRESH_SECRET) {
  throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be different.');
}

const generateAccessToken = (user) => jwt.sign(
  { id: user._id, role: user.role },
  JWT_SECRET,
  { expiresIn: ACCESS_TOKEN_EXPIRE }
);

const generateRefreshToken = (user) => jwt.sign(
  { id: user._id },
  JWT_REFRESH_SECRET,
  { expiresIn: `${REFRESH_TOKEN_EXPIRE_DAYS}d` }
);

const sendRefreshTokenCookie = (res, token) => {
  res.cookie('refreshToken', token, {
    httpOnly: true,
    expires: new Date(Date.now() + REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60 * 1000),
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  });
};

// Helper: unified response cho các bước OTP.
async function issueAndSendOtp({ email, purpose, payload = null }) {
  checkOtpQuota(email, purpose); // ném lỗi 429 nếu vượt cooldown/hạn mức
  const { code } = await OtpToken.issue({ email, purpose, payload });
  const result = await sendOtpEmail({ to: email, code, purpose });
  recordOtpIssue(email, purpose);
  return { delivered: result.delivered };
}

/* --------------------------- REGISTER (2 steps) --------------------------- */

/**
 * Step 1: user điền form đăng ký -> lưu payload tạm, gửi OTP về email.
 * KHÔNG tạo user ở bước này.
 */
exports.requestRegisterOtp = async (req, res, next) => {
  try {
    const { email, password, displayName } = req.body;

    const userExists = await User.findOne({ email });
    if (userExists) {
      return res.status(400).json({ success: false, message: 'Email đã được đăng ký sử dụng' });
    }

    const { delivered } = await issueAndSendOtp({
      email,
      purpose: 'register',
      payload: { email, password, displayName },
    });

    res.json({
      success: true,
      message: delivered
        ? `Mã OTP đã được gửi tới ${email}. Vui lòng kiểm tra hộp thư.`
        : `Đã gửi mã OTP tới ${email}. Vui lòng kiểm tra hộp thư (bao gồm mục Spam).`,
      email,
      delivered,
      // Chỉ trả về khi SMTP chưa cấu hình + dev mode. Production sẽ luôn null.
      ttlMinutes: OtpToken.OTP_TTL_MINUTES,
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    });
  } catch (error) {
    if (error && error.status) {
      return res.status(error.status).json({ success: false, message: error.message, retryAfter: error.retryAfter });
    }
    next(error);
  }
};

/**
 * Step 2: xác thực OTP -> tạo user thật. KHÔNG auto-login.
 */
exports.verifyRegisterOtp = async (req, res, next) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) {
      return res.status(400).json({ success: false, message: 'Thiếu email hoặc mã OTP.' });
    }

    const token = await OtpToken.verify({ email, purpose: 'register', code });
    const payload = token.payload || {};
    if (!payload.email || !payload.password || !payload.displayName) {
      return res.status(400).json({ success: false, message: 'Phiên đăng ký đã hết hạn. Vui lòng đăng ký lại.' });
    }

    // Double-check chưa có user
    const userExists = await User.findOne({ email: payload.email });
    if (userExists) {
      return res.status(400).json({ success: false, message: 'Email đã được đăng ký sử dụng.' });
    }

    const isFirstUser = (await User.countDocuments({})) === 0;
    const role = isFirstUser ? 'admin' : 'user';

    const user = await User.create({
      email: payload.email,
      password: payload.password,
      displayName: payload.displayName,
      role,
    });

    await AuditLog.create({
      userId: user._id,
      action: 'REGISTER',
      targetType: 'auth',
      targetId: user._id,
      details: `Đăng ký (đã xác thực email) — ${email} với quyền ${role}`,
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: 'Đăng ký thành công! Vui lòng đăng nhập bằng tài khoản vừa tạo.',
    });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    next(error);
  }
};

/* ------------------------- LOGIN with 2FA (email OTP) --------------------- */

/**
 * Step 1: verify creds -> nếu OK gửi OTP 2FA về email. KHÔNG cấp token.
 */
exports.login = async (req, res, next) => {
  try {
    const { email, password, captchaToken, captchaAnswer } = req.body;

    // SECURITY: yêu cầu captcha khi đã có >= FAIL_THRESHOLD lần thất bại
    // gần đây từ (IP + email). Chống brute-force mật khẩu bằng bot.
    if (isCaptchaRequired(req, email)) {
      if (!captchaToken || !captchaAnswer) {
        return res.status(428).json({
          success: false,
          code: 'CAPTCHA_REQUIRED',
          needsCaptcha: true,
          message: 'Vui lòng xác thực CAPTCHA để tiếp tục đăng nhập.',
        });
      }
      const v = verifyCaptcha(captchaToken, captchaAnswer);
      if (!v.ok) {
        return res.status(428).json({
          success: false,
          code: 'CAPTCHA_INVALID',
          needsCaptcha: true,
          message: 'CAPTCHA không hợp lệ hoặc đã hết hạn. Hãy làm mới và thử lại.',
          reason: v.reason,
        });
      }
    }

    const user = await User.findOne({ email }).select('+password +role');
    if (!user) {
      noteFailure(req, email);
      const needsCaptcha = isCaptchaRequired(req, email);
      return res.status(401).json({
        success: false,
        message: 'Email hoặc mật khẩu không chính xác',
        needsCaptcha,
      });
    }
    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_LOCKED',
        message: 'Tài khoản của bạn đã bị khóa bởi quản trị viên.',
        lockReason: user.lockReason || '',
        lockedAt: user.lockedAt || user.updatedAt || null,
        email: user.email,
        displayName: user.displayName,
      });
    }
    if (user.bannedUntil && user.bannedUntil > new Date()) {
      const secs = Math.ceil((user.bannedUntil - new Date()) / 1000);
      return res.status(403).json({
        success: false,
        code: 'BANNED',
        message: `Tài khoản đang bị tạm khoá${user.bannedReason ? ` (${user.bannedReason})` : ''}. Hết hạn sau ${Math.ceil(secs / 60)} phút.`,
        bannedUntil: user.bannedUntil,
      });
    }

    // Kiểm tra khoá tạm thời sau nhiều lần đăng nhập sai
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const secs = Math.ceil((user.lockedUntil - new Date()) / 1000);
      return res.status(423).json({
        success: false,
        message: `Tài khoản tạm khoá do đăng nhập sai nhiều lần. Thử lại sau ${Math.ceil(secs / 60)} phút.`,
        retryAfter: secs,
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
      let extraMsg = '';
      if (user.failedLoginAttempts >= 5) {
        user.lockedUntil = new Date(Date.now() + 15 * 60 * 1000); // khoá 15 phút
        extraMsg = ' Tài khoản đã bị khoá tạm thời 15 phút.';
        try {
          await AuditLog.create({
            userId: user._id, action: 'ACCOUNT_LOCKED', targetType: 'auth', targetId: user._id,
            details: `Khoá tạm 15 phút sau ${user.failedLoginAttempts} lần sai mật khẩu`, ipAddress: req.ip,
          });
        } catch (_) {}
      }
      await user.save();
      noteFailure(req, email);
      const remaining = Math.max(0, 5 - user.failedLoginAttempts);
      const needsCaptcha = isCaptchaRequired(req, email);
      return res.status(401).json({
        success: false,
        message: `Email hoặc mật khẩu không chính xác.${remaining ? ` Còn ${remaining} lần thử.` : ''}${extraMsg}`,
        needsCaptcha,
      });
    }

    // Đăng nhập đúng → clear captcha/fail counter cho (IP,email)
    clearFailures(req, email);

    // Đăng nhập đúng → reset counter
    if (user.failedLoginAttempts || user.lockedUntil) {
      user.failedLoginAttempts = 0;
      user.lockedUntil = null;
      user.lastLoginIp = req.ip;
      await user.save();
    }

    const { delivered } = await issueAndSendOtp({
      email: user.email,
      purpose: 'login_2fa',
      payload: { userId: String(user._id) },
    });

    res.json({
      success: true,
      needsOtp: true,
      email: user.email,
      message: delivered
        ? `Đã gửi OTP xác thực đăng nhập tới ${user.email}.`
        : `Đã gửi mã OTP tới email của bạn. Vui lòng kiểm tra hộp thư (bao gồm mục Spam).`,
      delivered,
      ttlMinutes: OtpToken.OTP_TTL_MINUTES,
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    });
  } catch (error) {
    if (error && error.status) {
      return res.status(error.status).json({ success: false, message: error.message, retryAfter: error.retryAfter });
    }
    next(error);
  }
};

/**
 * Step 2: xác thực OTP -> cấp access/refresh token.
 */
exports.verifyLoginOtp = async (req, res, next) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) {
      return res.status(400).json({ success: false, message: 'Thiếu email hoặc mã OTP.' });
    }

    const token = await OtpToken.verify({ email, purpose: 'login_2fa', code });
    const userId = token.payload && token.payload.userId;
    if (!userId) {
      return res.status(400).json({ success: false, message: 'Phiên xác thực không hợp lệ.' });
    }

    const user = await User.findById(userId).select('+role');
    if (!user) {
      return res.status(401).json({ success: false, message: 'Người dùng không khả dụng.' });
    }
    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_LOCKED',
        message: 'Tài khoản của bạn đã bị khóa bởi quản trị viên.',
        lockReason: user.lockReason || '',
        lockedAt: user.lockedAt || user.updatedAt || null,
        email: user.email,
        displayName: user.displayName,
      });
    }

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60 * 1000);
    user.refreshTokens.push({ token: refreshToken, expiresAt });
    user.refreshTokens = user.refreshTokens.filter(t => t.expiresAt > new Date());
    user.lastLogin = new Date();
    await user.save();

    sendRefreshTokenCookie(res, refreshToken);

    await AuditLog.create({
      userId: user._id,
      action: 'LOGIN',
      targetType: 'auth',
      targetId: user._id,
      details: 'Đăng nhập thành công (đã xác thực 2FA email)',
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      accessToken,
      user: {
        id: user._id,
        publicId: user.publicId || '',
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        avatar: user.avatar,
        language: user.language,
        theme: user.theme,
      },
    });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    next(error);
  }
};

/**
 * Resend OTP đăng nhập — dùng khi user không nhận được mã.
 * Cần biết email đang chờ; chỉ resend nếu vẫn còn token hợp lệ (tức là user đã login step-1 gần đây).
 */
exports.resendLoginOtp = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ success: false, message: 'Thiếu email.' });
    const existing = await OtpToken.findOne({ email: email.toLowerCase(), purpose: 'login_2fa' }).sort({ createdAt: -1 });
    if (!existing || !existing.payload || !existing.payload.userId) {
      return res.status(400).json({ success: false, message: 'Không có phiên đăng nhập chờ xác thực. Vui lòng đăng nhập lại.' });
    }
    const { delivered } = await issueAndSendOtp({
      email,
      purpose: 'login_2fa',
      payload: existing.payload,
    });
    res.json({ success: true, delivered, ttlMinutes: OtpToken.OTP_TTL_MINUTES, resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS });
  } catch (error) {
    if (error && error.status) {
      return res.status(error.status).json({ success: false, message: error.message, retryAfter: error.retryAfter });
    }
    next(error);
  }
};

/* --------------------------- FORGOT PASSWORD ----------------------------- */

exports.requestResetOtp = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ success: false, message: 'Thiếu email.' });

    const user = await User.findOne({ email });
    // FE đã gọi /auth/check-email trước để kiểm tra tài khoản; ở đây báo lỗi rõ ràng
    // để tránh gửi OTP tới email không tồn tại.
    if (!user) {
      return res.status(404).json({
        success: false,
        code: 'EMAIL_NOT_FOUND',
        message: 'Email này chưa có tài khoản. Vui lòng đăng ký trước.',
      });
    }

    const { delivered } = await issueAndSendOtp({
      email: user.email,
      purpose: 'reset',
      payload: { userId: String(user._id) },
    });

    res.json({
      success: true,
      message: delivered
        ? `Đã gửi OTP đặt lại mật khẩu tới ${user.email}.`
        : `Đã gửi mã OTP tới email của bạn. Vui lòng kiểm tra hộp thư (bao gồm mục Spam).`,
      email: user.email,
      delivered,
      ttlMinutes: OtpToken.OTP_TTL_MINUTES,
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    });
  } catch (error) {
    if (error && error.status) {
      return res.status(error.status).json({ success: false, message: error.message, retryAfter: error.retryAfter });
    }
    next(error);
  }
};

/**
 * Kiểm tra email đã có tài khoản hay chưa — dùng cho luồng "Quên mật khẩu"
 * để chặn gửi OTP tới email chưa đăng ký.
 */
exports.checkEmail = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ success: false, message: 'Thiếu email.' });
    const user = await User.findOne({ email });
    res.json({ success: true, exists: !!user, email });
  } catch (error) {
    next(error);
  }
};

/**
 * Xác thực OTP đặt-lại-mật-khẩu, KHÔNG đổi mật khẩu ngay. Nếu OTP đúng, phát
 * hành một "reset ticket" (JWT ngắn hạn) — FE sẽ đính kèm ticket khi gọi
 * /auth/reset-password để đặt mật khẩu mới. Nhờ vậy giao diện có thể tách
 * bước OTP và bước nhập mật khẩu rõ ràng.
 */
exports.verifyResetOtp = async (req, res, next) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) {
      return res.status(400).json({ success: false, message: 'Thiếu email hoặc mã OTP.' });
    }
    const token = await OtpToken.verify({ email, purpose: 'reset', code });
    const userId = token.payload && token.payload.userId;
    if (!userId) {
      return res.status(400).json({ success: false, message: 'Phiên đặt lại không hợp lệ.' });
    }
    const resetTicket = jwt.sign(
      { sub: String(userId), email: String(email).toLowerCase(), purpose: 'reset-ticket' },
      JWT_SECRET,
      { expiresIn: '10m' }
    );
    res.json({ success: true, resetTicket, expiresIn: 600, message: 'Mã OTP hợp lệ.' });
  } catch (error) {
    if (error && error.status) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    next(error);
  }
};

/**
 * Xác thực OTP + đặt mật khẩu mới trong cùng 1 bước.
 */
exports.resetPasswordWithOtp = async (req, res, next) => {
  try {
    const { email, code, newPassword, resetTicket } = req.body;
    if (!email || !newPassword || (!code && !resetTicket)) {
      return res.status(400).json({ success: false, message: 'Thiếu email, mã OTP hoặc mật khẩu mới.' });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ success: false, message: 'Mật khẩu mới phải chứa ít nhất 6 ký tự.' });
    }

    let userId;
    if (resetTicket) {
      try {
        const decoded = jwt.verify(resetTicket, JWT_SECRET);
        if (decoded.purpose !== 'reset-ticket' || String(decoded.email || '').toLowerCase() !== String(email).toLowerCase()) {
          return res.status(400).json({ success: false, message: 'Phiên đặt lại không hợp lệ.' });
        }
        userId = decoded.sub;
      } catch (_) {
        return res.status(400).json({ success: false, message: 'Phiên đặt lại đã hết hạn. Vui lòng xác minh OTP lại.' });
      }
    } else {
      const token = await OtpToken.verify({ email, purpose: 'reset', code });
      userId = token.payload && token.payload.userId;
      if (!userId) {
        return res.status(400).json({ success: false, message: 'Phiên đặt lại không hợp lệ.' });
      }
    }

    const user = await User.findById(userId).select('+password');
    if (!user) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản.' });
    }
    user.password = newPassword; // sẽ được hash trong pre-save
    // Thu hồi mọi refresh token để buộc đăng nhập lại
    user.refreshTokens = [];
    await user.save();

    await AuditLog.create({
      userId: user._id,
      action: 'PASSWORD_RESET',
      targetType: 'auth',
      targetId: user._id,
      details: 'Đặt lại mật khẩu qua OTP email',
      ipAddress: req.ip,
    });

    res.json({ success: true, message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập.' });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    next(error);
  }
};

/* ------------------------------- REFRESH -------------------------------- */

exports.refresh = async (req, res, next) => {
  try {
    const refreshToken = req.cookies.refreshToken;
    if (!refreshToken) {
      return res.status(401).json({ success: false, message: 'Không tìm thấy refresh token' });
    }

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, JWT_REFRESH_SECRET);
    } catch (err) {
      return res.status(401).json({ success: false, message: 'Refresh token hết hạn hoặc không hợp lệ' });
    }

    const user = await User.findById(decoded.id).select('+role');
    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: 'Người dùng không khả dụng' });
    }

    const tokenIndex = user.refreshTokens.findIndex(t => t.token === refreshToken);
    if (tokenIndex === -1) {
      user.refreshTokens = [];
      await user.save();
      res.clearCookie('refreshToken');
      return res.status(401).json({ success: false, message: 'Phát hiện tái sử dụng token. Đăng xuất tất cả thiết bị' });
    }

    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken(user);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60 * 1000);
    user.refreshTokens[tokenIndex] = { token: newRefreshToken, expiresAt };
    user.refreshTokens = user.refreshTokens.filter(t => t.expiresAt > new Date());
    await user.save();

    sendRefreshTokenCookie(res, newRefreshToken);

    res.json({ success: true, accessToken: newAccessToken });
  } catch (error) {
    if (error && error.status) {
      return res.status(error.status).json({ success: false, message: error.message, retryAfter: error.retryAfter });
    }
    next(error);
  }
};

exports.logout = async (req, res, next) => {
  try {
    const refreshToken = req.cookies.refreshToken;
    if (refreshToken) {
      try {
        const decoded = jwt.verify(refreshToken, JWT_REFRESH_SECRET);
        const user = await User.findById(decoded.id);
        if (user) {
          user.refreshTokens = user.refreshTokens.filter(t => t.token !== refreshToken);
          await user.save();
          await AuditLog.create({
            userId: user._id,
            action: 'LOGOUT',
            targetType: 'auth',
            targetId: user._id,
            details: 'Đăng xuất thành công',
            ipAddress: req.ip,
          });
        }
      } catch (_) { /* ignore */ }
    }

    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    });

    res.json({ success: true, message: 'Đăng xuất thành công' });
  } catch (error) {
    if (error && error.status) {
      return res.status(error.status).json({ success: false, message: error.message, retryAfter: error.retryAfter });
    }
    next(error);
  }
};

exports.getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    res.json({ success: true, user });
  } catch (error) {
    if (error && error.status) {
      return res.status(error.status).json({ success: false, message: error.message, retryAfter: error.retryAfter });
    }
    next(error);
  }
};

/* ------------------- Backward-compat: legacy /register ------------------- */
/**
 * Giữ endpoint cũ nhưng chuyển hướng thành gửi OTP để tránh vỡ client cũ.
 */
exports.register = exports.requestRegisterOtp;

/**
 * GET/POST /api/auth/captcha
 * Issue a fresh CAPTCHA challenge. Trả về câu hỏi + token đã ký HMAC.
 * Client gửi lại token+answer khi login.
 */
exports.issueCaptchaChallenge = async (req, res) => {
  const c = issueCaptcha();
  return res.json({
    success: true,
    token: c.token,
    question: c.question,
    expiresIn: c.expiresIn,
    threshold: FAIL_THRESHOLD,
  });
};

/**
 * GET /api/auth/captcha/status?email=...
 * Cho phép frontend kiểm tra trước xem có cần captcha không.
 */
exports.captchaStatus = async (req, res) => {
  const email = String(req.query.email || '').trim();
  return res.json({ success: true, needsCaptcha: isCaptchaRequired(req, email), threshold: FAIL_THRESHOLD });
};
