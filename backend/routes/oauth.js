/**
 * OAuth routes: Google, Facebook (passport) + Apple (chỉ cho phép iOS).
 *
 * v5 changes:
 *   - BỎ HOÀN TOÀN bước OTP cho OAuth. Sau khi provider callback thành công,
 *     server phát hành access + refresh token ngay và redirect FE về
 *     /#/oauth/callback?token=<access>  (refresh nằm ở httpOnly cookie).
 *   - Với Facebook: kiểm tra tuổi tài khoản (>= FACEBOOK_MIN_AGE_DAYS, mặc định 60)
 *     trước khi cấp token. Nếu không đủ → chặn với mã lỗi rõ ràng.
 */
const express = require('express');
const jwt = require('jsonwebtoken');
const passport = require('../config/passport');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');

const router = express.Router();

const ACCESS_TOKEN_EXPIRE = '15m';
const REFRESH_TOKEN_EXPIRE_DAYS = 7;
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET;

const frontendBase = () => {
  const raw = process.env.FRONTEND_URL || 'http://localhost:5173';
  return raw.split(',')[0].trim().replace(/\/$/, '');
};

const failureRedirect = (res, message) => {
  const params = new URLSearchParams({ error: message || 'oauth_failed' });
  return res.redirect(`${frontendBase()}/#/login?${params.toString()}`);
};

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

/**
 * Sau khi passport verify xong: phát token và redirect FE với accessToken trên hash.
 */
async function issueTokensAndRedirect(req, res, provider) {
  try {
    const user = req.user;
    if (!user) return failureRedirect(res, 'no_user');
    if (!user.isActive) return failureRedirect(res, 'account_disabled');

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60 * 1000);
    user.refreshTokens = (user.refreshTokens || []).filter(t => t.expiresAt > new Date());
    user.refreshTokens.push({ token: refreshToken, expiresAt });
    user.lastLogin = new Date();
    await user.save();

    sendRefreshTokenCookie(res, refreshToken);

    try {
      await AuditLog.create({
        userId: user._id,
        action: 'LOGIN',
        targetType: 'auth',
        targetId: user._id,
        details: `Đăng nhập OAuth thành công (${provider})`,
        ipAddress: req.ip,
      });
    } catch (_) { /* audit log optional */ }

    const params = new URLSearchParams({ token: accessToken, provider });
    return res.redirect(`${frontendBase()}/#/oauth/callback?${params.toString()}`);
  } catch (err) {
    console.error('[oauth] issueTokensAndRedirect error:', err);
    return failureRedirect(res, 'server_error');
  }
}

// Middleware: kiểm tra strategy đã đăng ký
const requireStrategy = (name, envKey) => (req, res, next) => {
  if (!process.env[envKey]) return failureRedirect(res, `${name}_not_configured`);
  // eslint-disable-next-line no-underscore-dangle
  if (!passport._strategy || !passport._strategy(name)) {
    return failureRedirect(res, `${name}_not_configured`);
  }
  next();
};

/* --------------------------------- Google -------------------------------- */
router.get(
  '/google',
  requireStrategy('google', 'GOOGLE_CLIENT_ID'),
  passport.authenticate('google', { scope: ['profile', 'email'], session: false })
);

router.get(
  '/google/callback',
  requireStrategy('google', 'GOOGLE_CLIENT_ID'),
  passport.authenticate('google', { session: false, failureRedirect: '/api/auth/oauth/failure?provider=google' }),
  (req, res) => issueTokensAndRedirect(req, res, 'google')
);

/* -------------------------------- Facebook ------------------------------- */
router.get(
  '/facebook',
  requireStrategy('facebook', 'FACEBOOK_APP_ID'),
  passport.authenticate('facebook', { scope: ['email'], session: false })
);

router.get(
  '/facebook/callback',
  requireStrategy('facebook', 'FACEBOOK_APP_ID'),
  passport.authenticate('facebook', { session: false, failureRedirect: '/api/auth/oauth/failure?provider=facebook' }),
  (req, res) => {
    // Nếu strategy đã set flag chặn tuổi tài khoản → redirect lỗi ngay.
    if (req.user && req.user.__fbAgeRejected) {
      const msg = req.user.__fbAgeReason || 'facebook_account_too_new';
      return failureRedirect(res, msg);
    }
    return issueTokensAndRedirect(req, res, 'facebook');
  }
);

/* ---------------------------------- Apple -------------------------------- */
function isIosUserAgent(ua = '') {
  if (!ua) return false;
  return /\b(iPhone|iPad|iPod)\b/i.test(ua);
}

router.get('/apple', (req, res) => {
  const ua = req.get('user-agent') || '';
  if (!isIosUserAgent(ua)) {
    return res.status(400).json({
      success: false,
      code: 'DEVICE_NOT_SUPPORTED',
      message: 'Đăng nhập Apple chỉ khả dụng trên thiết bị iOS. Thiết bị của bạn không tương thích.',
    });
  }
  return res.status(501).json({
    success: false,
    code: 'NOT_IMPLEMENTED',
    message: 'Đăng nhập Apple chưa được kích hoạt. Vui lòng cấu hình Apple Developer credentials.',
  });
});

/* ------------------------------- Failure end ----------------------------- */
router.get('/failure', (req, res) => {
  const provider = req.query.provider || 'oauth';
  return failureRedirect(res, `${provider}_failed`);
});

module.exports = router;
