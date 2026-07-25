const express = require('express');
const router = express.Router();
const {
  register,
  requestRegisterOtp,
  verifyRegisterOtp,
  login,
  verifyLoginOtp,
  resendLoginOtp,
  requestResetOtp,
  resetPasswordWithOtp,
  verifyResetOtp,
  checkEmail,
  refresh,
  logout,
  getMe,
  issueCaptchaChallenge,
  captchaStatus,
} = require('../controllers/authController');
const {
  validateRegister,
  validateLogin,
  validateVerifyOtp,
  validateResetRequest,
  validateResetSubmit,
} = require('../utils/validators');
const { protect } = require('../middleware/auth');
const {
  authLimiter,
  loginLimiter,
  otpVerifyLimiter,
  passwordResetLimiter,
  otpResendLimiter,
} = require('../middleware/rateLimiter');
const { captchaIssueLimiter } = require('../middleware/captcha');

// --- CAPTCHA ---
router.get('/captcha', captchaIssueLimiter, issueCaptchaChallenge);
router.post('/captcha', captchaIssueLimiter, issueCaptchaChallenge);
router.get('/captcha/status', captchaStatus);

// --- Registration (2-step OTP) ---
router.post('/register', authLimiter, validateRegister, requestRegisterOtp);
router.post('/register/request-otp', authLimiter, validateRegister, requestRegisterOtp);
router.post('/register/verify-otp', otpVerifyLimiter, validateVerifyOtp, verifyRegisterOtp);

// --- Login (creds + email OTP 2FA) ---
router.post('/login', loginLimiter, validateLogin, login);
router.post('/login/verify-otp', otpVerifyLimiter, validateVerifyOtp, verifyLoginOtp);
router.post('/login/resend-otp', otpResendLimiter, resendLoginOtp);

// --- Forgot password (OTP) ---
router.post('/check-email', authLimiter, validateResetRequest, checkEmail);
router.post('/forgot-password', passwordResetLimiter, validateResetRequest, requestResetOtp);
router.post('/reset-password/verify-otp', otpVerifyLimiter, validateVerifyOtp, verifyResetOtp);
router.post('/reset-password', otpVerifyLimiter, validateResetSubmit, resetPasswordWithOtp);

router.post('/refresh', refresh);
router.post('/logout', logout);
router.get('/me', protect, getMe);

module.exports = router;
