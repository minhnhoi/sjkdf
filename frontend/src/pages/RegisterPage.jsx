import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FiMail, FiLock, FiEye, FiEyeOff, FiUser, FiArrowLeft, FiArrowRight, FiShield,
} from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import OtpInput from '../components/auth/OtpInput';
import { AuthLeftPanel, AuthRightPanel } from '../components/auth/AuthSidePanels';
import '../styles/auth.css';

const IMG = (name) => `${import.meta.env.BASE_URL}images/${name}`;
const spaceBg    = IMG('space-bg.png');
const logoShield  = IMG('logo-shield.png');
const brandBanner = IMG('brand-register.png');

const RegisterPage = () => {
  const { register, verifyRegisterOtp } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [step, setStep] = useState('form');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState('');
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Password strength heuristic: length + variety
  const pwStrength = useMemo(() => {
    if (!password) return 0;
    let s = 0;
    if (password.length >= 6) s++;
    if (password.length >= 10) s++;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) s++;
    if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) s++;
    return Math.min(s, 4);
  }, [password]);

  const startCooldown = (s = 60) => {
    setResendCooldown(s);
    const iv = setInterval(() => {
      setResendCooldown((v) => { if (v <= 1) { clearInterval(iv); return 0; } return v - 1; });
    }, 1000);
  };

  const requestOtp = async () => {
    setLoading(true);
    const r = await register(email, password, displayName);
    setLoading(false);
    if (r.success) {
      setStep('otp');
      setOtp('');
      startCooldown(r.resendCooldownSeconds || 60);
      setNotice({ type: 'info', text: r.message || t('authX.otpSentTo', { email }) });
    } else {
      setNotice({ type: 'error', text: r.message });
    }
  };

  // Chính sách email: chỉ chấp nhận @gmail.com chuẩn, chặn trick dot/plus.
  // Server-side vẫn là nguồn sự thật; hàm này chỉ để báo lỗi nhanh trên UI.
  const checkGmailPolicy = (raw) => {
    const v = String(raw || '').trim().toLowerCase();
    const at = v.lastIndexOf('@');
    if (at < 1) return 'Email không hợp lệ.';
    const local = v.slice(0, at);
    const domain = v.slice(at + 1);
    if (domain !== 'gmail.com' && domain !== 'googlemail.com') {
      return 'Chỉ chấp nhận email @gmail.com. Vui lòng dùng đúng mail chuẩn.';
    }
    if (local.includes('+')) return 'Admin đã chặn trick dấu cộng (+alias) này. Vui lòng sử dụng đúng mail chuẩn.';
    if (local.includes('.')) return 'Admin đã chặn trick dot này. Vui lòng sử dụng đúng mail chuẩn (không dùng dấu chấm trong tên).';
    if (!/^[a-z0-9]+$/.test(local)) return 'Email không hợp lệ. Tên Gmail chỉ được chứa chữ và số.';
    if (local.length < 6 || local.length > 30) return 'Email Gmail phải có 6–30 ký tự phần tên.';
    return null;
  };

  const handleForm = async (e) => {
    e.preventDefault();
    setNotice(null);
    const emailErr = checkGmailPolicy(email);
    if (emailErr) { setNotice({ type: 'error', text: emailErr }); return; }
    if (password !== confirmPassword) {
      setNotice({ type: 'error', text: t('authX.pwMismatch') });
      return;
    }
    if (password.length < 6) {
      setNotice({ type: 'error', text: t('authX.pwMinChars') });
      return;
    }
    await requestOtp();
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    if (otp.length !== 6) {
      setNotice({ type: 'error', text: t('authX.otpNeedSix') });
      return;
    }
    setLoading(true);
    const r = await verifyRegisterOtp(email, otp);
    setLoading(false);
    if (r.success) {
      setNotice({ type: 'success', text: t('authX.registerSuccess') });
      setTimeout(() => navigate('/login'), 1400);
    } else {
      setNotice({ type: 'error', text: r.message });
    }
  };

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
          <FiShield /> <span>TẠO TÀI KHOẢN</span>
          <em>•</em><span>OTP EMAIL</span>
          <em>•</em><span>MIỄN PHÍ</span>
        </div>
      </header>

      <main className="sv-grid">
        <AuthLeftPanel variant="register" />

        <section className="sv-col-center">
          <div className="sv-card">
          <div className="sv-card-head">
            <img className="sv-card-banner" src={brandBanner} alt="Register — Premium Account Vault" />
            <div className="sv-steps">
              <span className="sv-step is-active" />
              <span className={`sv-step ${step === 'otp' ? 'is-active' : ''}`} />
            </div>
            <div className="sv-progress"><span style={{ width: step === 'otp' ? '100%' : '50%' }} /></div>
          </div>

          {step === 'form' && (
            <>
              <p className="sv-otp-sub" style={{ marginTop: 14 }}>
                {t('authX.registerSub') || 'Chỉ chấp nhận email @gmail.com chuẩn — không dùng dấu chấm hoặc +alias.'}
              </p>

              {notice && <div className={`sv-notice ${notice.type}`}>{notice.text}</div>}

              <form onSubmit={handleForm} className="sv-form">
                <div className="sv-field">
                  <label>{t('auth.displayName') || 'TÊN HIỂN THỊ'}</label>
                  <div className="sv-input">
                    <FiUser className="sv-input-ic" />
                    <input
                      type="text" required
                      placeholder={t('auth.displayName') || 'Nguyễn Văn A'}
                      value={displayName} onChange={(e) => setDisplayName(e.target.value)}
                    />
                  </div>
                </div>

                <div className="sv-field">
                  <label>{t('authX.emailField') || 'EMAIL'}</label>
                  <div className="sv-input">
                    <FiMail className="sv-input-ic" />
                    <input
                      type="email" required autoComplete="email"
                      placeholder={t('authX.emailPlaceholder') || 'ten@gmail.com'}
                      value={email} onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </div>

                <div className="sv-field">
                  <label>{t('authX.passwordField') || 'MẬT KHẨU'}</label>
                  <div className="sv-input">
                    <FiLock className="sv-input-ic" />
                    <input
                      type={showPassword ? 'text' : 'password'} required
                      autoComplete="new-password" placeholder="••••••••••••"
                      value={password} onChange={(e) => setPassword(e.target.value)}
                    />
                    <button type="button" className="sv-input-btn" tabIndex={-1}
                      onClick={() => setShowPassword((s) => !s)}>
                      {showPassword ? <FiEyeOff /> : <FiEye />}
                    </button>
                  </div>
                  <div className={`sv-pw-strength s${pwStrength}`}>
                    <span /><span /><span /><span />
                  </div>
                </div>

                <div className="sv-field">
                  <label>{t('auth.confirmPassword') || 'NHẬP LẠI MẬT KHẨU'}</label>
                  <div className={`sv-input ${confirmPassword && confirmPassword !== password ? 'is-invalid' : ''}`}>
                    <FiLock className="sv-input-ic" />
                    <input
                      type={showPassword ? 'text' : 'password'} required
                      placeholder="••••••••••••"
                      value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </div>
                </div>

                <button className="sv-btn-primary" type="submit" disabled={loading}>
                  <span>{loading ? (t('authX.registerSendingCode') || 'Đang gửi mã…') : (t('authX.registerSendCode') || 'Gửi mã xác minh')}</span>
                  <span className="sv-btn-arrow"><FiArrowRight /></span>
                </button>
              </form>

              <div className="sv-signup">
                {t('authX.hasAccount') || 'Đã có tài khoản?'}{' '}
                <Link to="/login" className="sv-link">{t('authX.loginLink') || 'Đăng nhập'}</Link>
              </div>
            </>
          )}

          {step === 'otp' && (
            <>
              <h3 className="sv-otp-title">{t('authX.verifyTitle') || 'Xác minh email'}</h3>
              <p className="sv-otp-sub">{t('authX.verifySub', { email }) || `Mã đã được gửi tới ${email}`}</p>

              {notice && <div className={`sv-notice ${notice.type}`}>{notice.text}</div>}

              <form onSubmit={handleVerify} className="sv-form">
                <div className="sv-field">
                  <label>MÃ OTP (6 SỐ)</label>
                  <OtpInput value={otp} onChange={setOtp} />
                </div>

                <button className="sv-btn-primary" type="submit" disabled={loading || otp.length !== 6}>
                  <span>{loading ? (t('authX.verifyProcessing') || 'Đang xác minh…') : (t('authX.registerCreateBtn') || 'Tạo tài khoản')}</span>
                  <span className="sv-btn-arrow"><FiArrowRight /></span>
                </button>

                <div className="sv-row-actions">
                  <button type="button" className="sv-btn-secondary"
                    onClick={() => { setStep('form'); setOtp(''); setNotice(null); }}>
                    <FiArrowLeft /> {t('authX.backBtn') || 'Quay lại'}
                  </button>
                  <button type="button" className="sv-btn-secondary"
                    disabled={resendCooldown > 0 || loading} onClick={requestOtp}>
                    {resendCooldown > 0 ? (t('authX.resendCooldown', { sec: resendCooldown }) || `Gửi lại (${resendCooldown}s)`) : (t('authX.resendBtn') || 'Gửi lại mã')}
                  </button>
                </div>
              </form>
            </>
          )}
          </div>
        </section>

        <AuthRightPanel variant="register" />
      </main>
    </div>
  );
};

export default RegisterPage;
