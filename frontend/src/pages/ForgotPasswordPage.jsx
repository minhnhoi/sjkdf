import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  FiMail, FiLock, FiEye, FiEyeOff, FiArrowLeft, FiArrowRight, FiShield, FiCheck,
} from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import OtpInput from '../components/auth/OtpInput';
import { AuthLeftPanel, AuthRightPanel } from '../components/auth/AuthSidePanels';
import '../styles/auth.css';

const IMG = (name) => `${import.meta.env.BASE_URL}images/${name}`;
const spaceBg    = IMG('space-bg.png');
const logoShield  = IMG('logo-shield.png');
const brandBanner = IMG('brand-reset.png');

/**
 * Luồng "Quên mật khẩu":
 *   Bước 1 (email): Kiểm tra tài khoản có tồn tại (POST /auth/check-email);
 *                   nếu OK thì yêu cầu OTP (POST /auth/forgot-password).
 *   Bước 2 (otp):   Người dùng nhập OTP -> xác thực (POST /auth/reset-password/verify-otp)
 *                   -> nhận resetTicket JWT ngắn hạn.
 *   Bước 3 (reset): Chỉ khi có resetTicket mới cho phép nhập mật khẩu mới.
 *
 * Layout dùng chung sv-grid 3 cột như trang Login (left benefits + card + right stats).
 */
const ForgotPasswordPage = () => {
  const { requestPasswordReset, resetPassword, checkEmailExists, verifyResetOtp } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const prefilled = (location.state && location.state.email) || '';
  const alreadySent = !!(location.state && location.state.sent);
  const initialCooldown = (location.state && location.state.resendCooldownSeconds) || 0;

  const [step, setStep] = useState(alreadySent ? 'otp' : 'email');
  const [email, setEmail] = useState(prefilled);
  const [otp, setOtp] = useState('');
  const [resetTicket, setResetTicket] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(initialCooldown);

  useEffect(() => {
    if (initialCooldown > 0) {
      const iv = setInterval(() => {
        setResendCooldown((v) => { if (v <= 1) { clearInterval(iv); return 0; } return v - 1; });
      }, 1000);
      return () => clearInterval(iv);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startCooldown = (s = 60) => {
    setResendCooldown(s);
    const iv = setInterval(() => {
      setResendCooldown((v) => { if (v <= 1) { clearInterval(iv); return 0; } return v - 1; });
    }, 1000);
  };

  const emailValid = /\S+@\S+\.\S+/.test(email);

  const requestOtp = async () => {
    setLoading(true);
    const r = await requestPasswordReset(email);
    setLoading(false);
    if (r.success) {
      setStep('otp');
      setOtp('');
      setResetTicket('');
      startCooldown(r.resendCooldownSeconds || 60);
      setNotice({ type: 'info', text: r.message || t('authX.otpSentTo', { email }) });
    } else {
      setNotice({ type: 'error', text: r.message });
    }
  };

  const handleEmail = async (e) => {
    e.preventDefault();
    setNotice(null);
    if (!email) return;
    setLoading(true);
    const chk = await checkEmailExists(email);
    if (!chk.success) {
      setLoading(false);
      setNotice({ type: 'error', text: chk.message || 'Không thể kiểm tra email.' });
      return;
    }
    if (!chk.exists) {
      setLoading(false);
      setNotice({ type: 'error', text: 'Email này chưa có tài khoản. Vui lòng đăng ký trước.' });
      return;
    }
    setLoading(false);
    await requestOtp();
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setNotice(null);
    if (otp.length !== 6) {
      setNotice({ type: 'error', text: t('authX.otpNeedSix') });
      return;
    }
    setLoading(true);
    const r = await verifyResetOtp(email, otp);
    setLoading(false);
    if (r.success && r.resetTicket) {
      setResetTicket(r.resetTicket);
      setStep('reset');
      setNotice({ type: 'success', text: 'Xác minh OTP thành công. Nhập mật khẩu mới của bạn.' });
    } else {
      setNotice({ type: 'error', text: r.message || 'Mã OTP không đúng.' });
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setNotice(null);
    if (!resetTicket) {
      setNotice({ type: 'error', text: 'Phiên đặt lại đã hết hạn. Vui lòng xác minh OTP lại.' });
      setStep('otp');
      return;
    }
    if (newPassword.length < 6) {
      setNotice({ type: 'error', text: t('authX.pwMinChars') });
      return;
    }
    if (newPassword !== confirmPassword) {
      setNotice({ type: 'error', text: t('authX.pwMismatch') });
      return;
    }
    setLoading(true);
    const r = await resetPassword(email, resetTicket, newPassword);
    setLoading(false);
    if (r.success) {
      setNotice({ type: 'success', text: t('authX.resetSuccess') || 'Đặt lại mật khẩu thành công. Đang chuyển đến trang đăng nhập…' });
      setTimeout(() => navigate('/login'), 1400);
    } else {
      setNotice({ type: 'error', text: r.message });
    }
  };

  const progressPct = step === 'email' ? 33 : step === 'otp' ? 66 : 100;

  return (
    <div className="sv-login">
      <img src={spaceBg} alt="" className="sv-bg" />
      <div className="sv-bg-overlay" />

      <header className="sv-header">
        <div className="sv-brand">
          <div className="sv-brand-mark">
            <img src={logoShield} alt="Secure Vault logo" />
          </div>
          <div className="sv-brand-txt">
            <div className="sv-brand-title">Secure Vault</div>
            <div className="sv-brand-sub">MANAGE ACCOUNT VIP</div>
          </div>
        </div>
        <div className="sv-badge">
          <FiShield /> <span>KHÔI PHỤC AN TOÀN</span>
          <em>•</em><span>OTP 6 SỐ</span>
          <em>•</em><span>10 PHÚT</span>
        </div>
      </header>

      <main className="sv-grid">
        <AuthLeftPanel variant="forgot" />

        <section className="sv-col-center">
          <div className="sv-card">
            <div className="sv-card-head">
              <img className="sv-card-banner" src={brandBanner} alt="Reset password — Premium Account Vault" />
              <div className="sv-steps">
                <span className={`sv-step ${step ? 'is-active' : ''}`} />
                <span className={`sv-step ${step === 'otp' || step === 'reset' ? 'is-active' : ''}`} />
                <span className={`sv-step ${step === 'reset' ? 'is-active' : ''}`} />
              </div>
              <div className="sv-progress"><span style={{ width: `${progressPct}%` }} /></div>
            </div>

            {step === 'email' && (
              <>
                <p className="sv-otp-sub" style={{ marginTop: 14 }}>
                  Nhập email tài khoản, chúng tôi sẽ gửi mã OTP 6 số để xác minh.
                </p>
                {notice && <div className={`sv-notice ${notice.type}`}>{notice.text}</div>}
                <form onSubmit={handleEmail} className="sv-form">
                  <div className="sv-field">
                    <label>EMAIL</label>
                    <div className="sv-input">
                      <FiMail className="sv-input-ic" />
                      <input
                        type="email" required autoComplete="email"
                        placeholder="you@example.com"
                        value={email} onChange={(e) => setEmail(e.target.value)}
                      />
                      {emailValid && <span className="sv-input-ok"><FiCheck /></span>}
                    </div>
                  </div>
                  <button className="sv-btn-primary" type="submit" disabled={loading || !emailValid}>
                    <span>{loading ? 'Đang kiểm tra…' : 'Gửi mã xác minh'}</span>
                    <span className="sv-btn-arrow"><FiArrowRight /></span>
                  </button>
                </form>
                <div className="sv-help">
                  <Link to="/login" className="sv-back-link">
                    <FiArrowLeft /> Quay lại đăng nhập
                  </Link>
                </div>
              </>
            )}

            {step === 'otp' && (
              <>
                <p className="sv-otp-sub" style={{ marginTop: 14 }}>
                  Mã đã được gửi tới <strong style={{ color: '#fff' }}>{email}</strong>. Nhập 6 số để tiếp tục.
                </p>
                {notice && <div className={`sv-notice ${notice.type}`}>{notice.text}</div>}
                <form onSubmit={handleVerifyOtp} className="sv-form">
                  <div className="sv-field">
                    <label>MÃ OTP (6 SỐ)</label>
                    <OtpInput value={otp} onChange={setOtp} />
                  </div>
                  <button className="sv-btn-primary" type="submit" disabled={loading || otp.length !== 6}>
                    <span>{loading ? 'Đang xác minh…' : 'Xác minh OTP'}</span>
                    <span className="sv-btn-arrow"><FiArrowRight /></span>
                  </button>
                  <div className="sv-row-actions">
                    <button type="button" className="sv-btn-secondary"
                      onClick={() => { setStep('email'); setOtp(''); setNotice(null); }}>
                      <FiArrowLeft /> Quay lại
                    </button>
                    <button type="button" className="sv-btn-secondary"
                      disabled={resendCooldown > 0 || loading} onClick={requestOtp}>
                      {resendCooldown > 0 ? `Gửi lại (${resendCooldown}s)` : 'Gửi lại mã'}
                    </button>
                  </div>
                </form>
              </>
            )}

            {step === 'reset' && (
              <>
                <p className="sv-otp-sub" style={{ marginTop: 14 }}>
                  <FiCheck style={{ verticalAlign: 'middle', color: '#34d399' }} /> Đã xác minh. Đặt mật khẩu mới cho <strong style={{ color: '#fff' }}>{email}</strong>.
                </p>
                {notice && <div className={`sv-notice ${notice.type}`}>{notice.text}</div>}
                <form onSubmit={handleReset} className="sv-form">
                  <div className="sv-field">
                    <label>MẬT KHẨU MỚI</label>
                    <div className="sv-input">
                      <FiLock className="sv-input-ic" />
                      <input
                        type={showPassword ? 'text' : 'password'} required
                        autoComplete="new-password" placeholder="••••••••••••"
                        value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
                      />
                      <button type="button" className="sv-input-btn" tabIndex={-1}
                        onClick={() => setShowPassword((s) => !s)}>
                        {showPassword ? <FiEyeOff /> : <FiEye />}
                      </button>
                    </div>
                  </div>
                  <div className="sv-field">
                    <label>NHẬP LẠI MẬT KHẨU</label>
                    <div className={`sv-input ${confirmPassword && confirmPassword !== newPassword ? 'is-invalid' : ''}`}>
                      <FiLock className="sv-input-ic" />
                      <input
                        type={showPassword ? 'text' : 'password'} required
                        placeholder="••••••••••••"
                        value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)}
                      />
                    </div>
                  </div>
                  <button className="sv-btn-primary" type="submit" disabled={loading}>
                    <span>{loading ? 'Đang xử lý…' : 'Xác nhận đặt lại'}</span>
                    <span className="sv-btn-arrow"><FiArrowRight /></span>
                  </button>
                  <div className="sv-row-actions">
                    <button type="button" className="sv-btn-secondary"
                      onClick={() => { setStep('otp'); setNewPassword(''); setConfirmPassword(''); setResetTicket(''); setNotice(null); }}>
                      <FiArrowLeft /> Xác minh lại
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </section>

        <AuthRightPanel variant="forgot" />
      </main>
    </div>
  );
};

export default ForgotPasswordPage;
