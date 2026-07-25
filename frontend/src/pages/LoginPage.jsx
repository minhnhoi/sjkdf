import React, { useState, useCallback, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FiMail, FiLock, FiEye, FiEyeOff, FiArrowLeft, FiShield, FiRefreshCw,
  FiArrowRight, FiZap, FiBarChart2, FiCheck,
} from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import OtpInput from '../components/auth/OtpInput';
import api from '../api/axios';
import AccountLockedModal from '../components/auth/AccountLockedModal';

import '../styles/auth.css';

// All images are served from /public/images via Vite's BASE_URL so they can be
// swapped/managed as static assets without touching the bundler.
const IMG = (name) => `${import.meta.env.BASE_URL}images/${name}`;

const spaceBg           = IMG('space-bg.png');
const shieldHero        = IMG('shield-hero.png');
const logoShield        = IMG('logo-shield.png');        // brand logo (header)
const brandBanner       = IMG('brand-login.png');        // "Secure Vault" banner (card head)
const icHeadset         = IMG('ic-headset.png');
const icGoogle          = IMG('ic-google.png');
const icShieldBlue      = IMG('ic-shield-blue.png');
const icUsers           = IMG('ic-users.png');
const icDoc             = IMG('ic-doc.png');
const icShieldOrange    = IMG('ic-shield-orange.png');
const icPadlockOrange   = IMG('ic-padlock-orange.png');
const icFacebook        = IMG('ic-facebook.png');
const icMicrosoft       = IMG('ic-microsoft.png');
const icApple           = IMG('ic-apple.png');

// Derive the backend health-check URL from the API base ("<host>/api" -> "<host>/health").
const HEALTH_URL = (() => {
  const base = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
  return base.replace(/\/api\/?$/, '') + '/health';
})();

const LoginPage = () => {

  // ==== OAuth helpers ====
  // Backend base URL (bỏ hậu tố /api để build endpoint OAuth thuần).
  const OAUTH_BASE = ((import.meta.env.VITE_API_URL || 'http://localhost:5000/api')
    .replace(/\/api\/?$/, ''));

  const startOAuth = (provider) => {
    // Full page redirect sang backend → provider → callback → về /#/oauth/callback
    window.location.href = `${OAUTH_BASE}/api/auth/oauth/${provider}`;
  };

  const isIosDevice = () => {
    const ua = navigator.userAgent || '';
    if (/iPad|iPhone|iPod/.test(ua)) return true;
    // iPadOS 13+ giả macOS: kiểm tra thêm touch points.
    if (/Macintosh/.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1) return true;
    return false;
  };

  const handleAppleLogin = () => {
    if (!isIosDevice()) {
      setNotice({ type: 'error', message: 'Đăng nhập Apple chỉ khả dụng trên thiết bị iOS. Thiết bị của bạn không tương thích.' });
      return;
    }
    startOAuth('apple');
  };
  const { login, verifyLoginOtp, resendLoginOtp, requestPasswordReset, fetchCaptcha } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [step, setStep] = useState('creds');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState('');
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [needsCaptcha, setNeedsCaptcha] = useState(false);
  const [captcha, setCaptcha] = useState(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [lockedInfo, setLockedInfo] = useState(null); // { email, displayName, reason, lockedAt }

  // Backend health status: 'online' | 'offline'. Polled every 15s.
  const [backendStatus, setBackendStatus] = useState('online');

  useEffect(() => {
    let alive = true;
    const ping = async () => {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 5000);
        const res = await fetch(HEALTH_URL, { signal: ctrl.signal, cache: 'no-store' });
        clearTimeout(t);
        if (!alive) return;
        setBackendStatus(res.ok ? 'online' : 'offline');
      } catch {
        if (alive) setBackendStatus('offline');
      }
    };
    ping();
    const iv = setInterval(ping, 15000);
    return () => { alive = false; clearInterval(iv); };
  }, []);

  const emailValid = /\S+@\S+\.\S+/.test(email);

  const [totalAccounts, setTotalAccounts] = useState(null);
  useEffect(() => {
    let alive = true;
    api.get('/dashboard/public-stats')
      .then(r => { if (alive && r.data && typeof r.data.totalAccounts === 'number') setTotalAccounts(r.data.totalAccounts); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  const formatCount = (n) => (n == null ? '—' : n.toLocaleString('vi-VN'));

  const loadCaptcha = useCallback(async () => {
    setCaptchaLoading(true);
    const r = await fetchCaptcha();
    setCaptchaLoading(false);
    if (r.success) {
      setCaptcha({ token: r.token, question: r.question });
      setCaptchaAnswer('');
    } else {
      setNotice({ type: 'error', text: r.message });
    }
  }, [fetchCaptcha]);

  const startCooldown = (s = 60) => {
    setResendCooldown(s);
    const iv = setInterval(() => {
      setResendCooldown((v) => { if (v <= 1) { clearInterval(iv); return 0; } return v - 1; });
    }, 1000);
  };

  const handleCreds = async (e) => {
    e.preventDefault();
    if (!email || !password) return;
    if (needsCaptcha && (!captcha || !captchaAnswer)) {
      setNotice({ type: 'error', text: 'Vui lòng giải CAPTCHA trước khi đăng nhập.' });
      if (!captcha) loadCaptcha();
      return;
    }
    setLoading(true);
    setNotice(null);
    const captchaPayload = needsCaptcha && captcha
      ? { token: captcha.token, answer: captchaAnswer }
      : null;
    const r = await login(email, password, captchaPayload);
    setLoading(false);
    if (needsCaptcha || r.needsCaptcha) {
      setCaptcha(null);
      setCaptchaAnswer('');
    }
    if (r.success) {
      setNeedsCaptcha(false);
      setStep('otp');
      setOtp('');
      startCooldown(r.resendCooldownSeconds || 60);
      setNotice({ type: 'info', text: r.message || t('authX.otpSentTo', { email: r.email || email }) });
    } else {
      if (r.code === 'ACCOUNT_LOCKED') {
        setLockedInfo({
          email: r.lockedEmail || email,
          displayName: r.lockedDisplayName || '',
          reason: r.lockReason || '',
          lockedAt: r.lockedAt || null,
        });
        return;
      }
      if (r.needsCaptcha) {
        setNeedsCaptcha(true);
        loadCaptcha();
      }
      setNotice({ type: 'error', text: r.message });
    }
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    if (otp.length !== 6) {
      setNotice({ type: 'error', text: t('authX.otpNeedSix') });
      return;
    }
    setLoading(true);
    setNotice(null);
    const r = await verifyLoginOtp(email, otp);
    setLoading(false);
    if (r.success) { navigate('/dashboard'); return; }
    if (r.code === 'ACCOUNT_LOCKED') {
      setLockedInfo({
        email: r.lockedEmail || email,
        displayName: r.lockedDisplayName || '',
        reason: r.lockReason || '',
        lockedAt: r.lockedAt || null,
      });
      return;
    }
    setNotice({ type: 'error', text: r.message });
  };

  const handleResend = async () => {
    if (resendCooldown > 0) return;
    setLoading(true);
    const r = await resendLoginOtp(email);
    setLoading(false);
    if (r.success) {
      setNotice({ type: 'success', text: t('authX.resendSuccess') });
      startCooldown(r.resendCooldownSeconds || 60);
    } else {
      setNotice({ type: 'error', text: r.message || t('authX.resendFailed') });
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setNotice(null);
    if (!email) {
      setNotice({ type: 'error', text: t('authX.forgotEmailRequired') });
      return;
    }
    setForgotLoading(true);
    const r = await requestPasswordReset(email);
    setForgotLoading(false);
    if (r.success) {
      navigate('/forgot-password', { state: { email, sent: true, resendCooldownSeconds: r.resendCooldownSeconds || 60 } });
    } else {
      setNotice({ type: 'error', text: r.message || t('authX.forgotFailed') });
    }
  };

  const isOffline = backendStatus === 'offline';
  const statusLabel = isOffline
    ? 'HỆ THỐNG TẠM GIÁN ĐOẠN'
    : 'HỆ THỐNG HOẠT ĐỘNG 24/7';

  return (
    <div className="sv-login">
      <img src={spaceBg} alt="" className="sv-bg" />
      <div className="sv-bg-overlay" />

      {/* HEADER */}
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
          <FiLock /> <span>ENCRYPTED</span>
          <em>•</em><span>2FA</span>
          <em>•</em><span>AUDIT-READY</span>
        </div>
      </header>

      {/* MAIN GRID */}
      <main className="sv-grid">
        {/* LEFT */}
        <section className="sv-col-left">
          <h1 className="sv-hero">
            <span>Chào mừng</span>
            <span className="sv-hero-grad">trở lại!</span>
          </h1>
          <p className="sv-hero-sub">
            Đăng nhập để truy cập và quản lý<br />
            tài khoản của bạn một cách <span className="sv-accent">an toàn.</span>
          </p>

          <ul className="sv-benefits">
            <li>
              <span className="sv-bicon sv-bicon--purple"><FiShield /></span>
              <div>
                <div className="sv-btitle">Bảo mật tối đa</div>
                <div className="sv-btext">Mã hóa AES-256, 2FA,<br />bảo vệ nhiều lớp</div>
              </div>
            </li>
            <li>
              <span className="sv-bicon sv-bicon--cyan"><FiZap /></span>
              <div>
                <div className="sv-btitle">Truy cập nhanh chóng</div>
                <div className="sv-btext">Đồng bộ đa thiết bị,<br />tốc độ vượt trội</div>
              </div>
            </li>
            <li>
              <span className="sv-bicon sv-bicon--emerald"><FiBarChart2 /></span>
              <div>
                <div className="sv-btitle">Kiểm soát toàn diện</div>
                <div className="sv-btext">Audit log chi tiết,<br />quản lý thông minh</div>
              </div>
            </li>
          </ul>
        </section>

        {/* CENTER — LOGIN CARD */}
        <section className="sv-col-center">
          <div className="sv-card">
            <div className="sv-card-head">
              <img className="sv-card-banner" src={brandBanner} alt="Secure Vault" />
              <div className="sv-steps">
                <span className={`sv-step ${step === 'creds' || step === 'otp' ? 'is-active' : ''}`} />
                <span className={`sv-step ${step === 'otp' ? 'is-active' : ''}`} />
              </div>
              <div className="sv-progress"><span style={{ width: step === 'otp' ? '100%' : '55%' }} /></div>
            </div>

            {step === 'creds' && (
              <>
                {notice && <div className={`sv-notice ${notice.type}`}>{notice.text}</div>}

                <form onSubmit={handleCreds} className="sv-form">
                  <div className="sv-field">
                    <label>{t('authX.emailField') || 'EMAIL'}</label>
                    <div className="sv-input">
                      <FiMail className="sv-input-ic" />
                      <input
                        type="email" required autoComplete="email"
                        placeholder={t('authX.emailPlaceholder') || 'you@example.com'}
                        value={email} onChange={(e) => setEmail(e.target.value)}
                      />
                      {emailValid && (
                        <span className="sv-input-ok"><FiCheck /></span>
                      )}
                    </div>
                  </div>

                  <div className="sv-field">
                    <label>{t('authX.passwordField') || 'MẬT KHẨU'}</label>
                    <div className="sv-input">
                      <FiLock className="sv-input-ic" />
                      <input
                        type={showPassword ? 'text' : 'password'} required
                        autoComplete="current-password"
                        placeholder="••••••••••••"
                        value={password} onChange={(e) => setPassword(e.target.value)}
                      />
                      <button type="button" className="sv-input-btn" onClick={() => setShowPassword((s) => !s)} tabIndex={-1}>
                        {showPassword ? <FiEyeOff /> : <FiEye />}
                      </button>
                    </div>
                  </div>

                  <div className="sv-forgot">
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      disabled={forgotLoading}
                      className="sv-link"
                    >
                      {forgotLoading ? t('authX.forgotSending') : (t('authX.forgotLink') || 'Quên mật khẩu?')}
                    </button>
                  </div>

                  {needsCaptcha && (
                    <div className="sv-field sv-captcha">
                      <label><FiShield /> Xác minh bạn không phải bot</label>
                      <div className="sv-captcha-row">
                        <div className="sv-captcha-q">
                          {captchaLoading ? 'Đang tải…' : (captcha?.question || '—')} = ?
                        </div>
                        <button type="button" className="sv-captcha-reload" onClick={loadCaptcha} disabled={captchaLoading} title="Đổi câu hỏi khác">
                          <FiRefreshCw />
                        </button>
                      </div>
                      <div className="sv-input">
                        <input
                          type="text" inputMode="numeric" autoComplete="off"
                          placeholder="Nhập đáp án"
                          value={captchaAnswer}
                          onChange={(e) => setCaptchaAnswer(e.target.value)}
                        />
                      </div>
                    </div>
                  )}

                  <button
                    className="sv-btn-primary"
                    type="submit"
                    disabled={loading || (needsCaptcha && (!captcha || !captchaAnswer))}
                  >
                    <span>{loading ? (t('authX.loginProcessing') || 'Đang xử lý…') : (t('auth.loginBtn') || 'Đăng nhập')}</span>
                    <span className="sv-btn-arrow"><FiArrowRight /></span>
                  </button>
                </form>

                <div className="sv-signup">
                  {t('authX.noAccount') || 'Chưa có tài khoản?'}{' '}
                  <Link to="/register" className="sv-link">{t('authX.registerLink') || 'Đăng ký ngay'}</Link>
                </div>

                <div className="sv-divider"><span>HOẶC ĐĂNG NHẬP BẰNG</span></div>

                <div className="sv-social">
                  <button type="button" className="sv-social-btn" onClick={() => startOAuth('google')}><img src={icGoogle} alt="" /><span>Google</span></button>
                  <button type="button" className="sv-social-btn" onClick={() => startOAuth('facebook')}><img src={icFacebook} alt="" /><span>Facebook</span></button>
                  <button type="button" className="sv-social-btn" onClick={handleAppleLogin}><img src={icApple} alt="" /><span>Apple</span></button>
                  <button type="button" className="sv-social-btn"><img src={icMicrosoft} alt="" /><span>Microsoft</span></button>
                </div>

                <div className="sv-trust">
                  <span><FiShield /> Bảo mật cấp doanh nghiệp</span>
                  <em>•</em><span>OTP qua Email</span>
                  <em>•</em><span>Audit log đầy đủ</span>
                </div>
              </>
            )}

            {step === 'otp' && (
              <>
                <h3 className="sv-otp-title">{t('authX.verifyTitle')}</h3>
                <p className="sv-otp-sub">{t('authX.verifySub', { email })}</p>

                {notice && <div className={`sv-notice ${notice.type}`}>{notice.text}</div>}

                <form onSubmit={handleVerify} className="sv-form">
                  <OtpInput value={otp} onChange={setOtp} />

                  <button className="sv-btn-primary" type="submit" disabled={loading || otp.length !== 6}>
                    <span>{loading ? t('authX.verifyProcessing') : t('authX.verifyBtn')}</span>
                    <span className="sv-btn-arrow"><FiArrowRight /></span>
                  </button>

                  <div className="sv-row-actions">
                    <button type="button" className="sv-btn-secondary" onClick={() => { setStep('creds'); setOtp(''); setNotice(null); }}>
                      <FiArrowLeft /> {t('authX.backBtn')}
                    </button>
                    <button type="button" className="sv-btn-secondary" disabled={resendCooldown > 0 || loading} onClick={handleResend}>
                      {resendCooldown > 0 ? t('authX.resendCooldown', { sec: resendCooldown }) : t('authX.resendBtn')}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </section>

        {/* RIGHT */}
        <section className="sv-col-right">
          <div className="sv-hero-shield">
            <div className="sv-hero-glow" />
            <img src={shieldHero} alt="Shield" />
          </div>

          <div className="sv-stats">
            <div className={`sv-stats-head sv-status sv-status--${isOffline ? 'offline' : 'online'}`}>
              <span>{statusLabel}</span>
              <span
                className="sv-live-dot"
                title={isOffline ? 'Backend offline' : 'Backend online'}
                aria-label={isOffline ? 'Backend offline' : 'Backend online'}
              />
            </div>
            <div className="sv-stat-row">
              <div className="sv-stat-ic"><img src={icUsers} alt="" /></div>
              <div><div className="sv-stat-val">{formatCount(totalAccounts)}</div><div className="sv-stat-lb">Tài khoản đang quản lý</div></div>
            </div>
            <div className="sv-stat-row">
              <div className="sv-stat-ic"><img src={icShieldBlue} alt="" /></div>
              <div><div className="sv-stat-val">99.98%</div><div className="sv-stat-lb">Thời gian hoạt động</div></div>
            </div>
            <div className="sv-stat-row">
              <div className="sv-stat-ic"><img src={icPadlockOrange} alt="" /></div>
              <div><div className="sv-stat-val">256-bit</div><div className="sv-stat-lb">Mã hóa bảo mật</div></div>
            </div>
          </div>

          <div className="sv-quote">
            <div className="sv-quote-mark sv-qm-l">“</div>
            <div className="sv-quote-mark sv-qm-r">”</div>
            <div className="sv-quote-title">An toàn · Nhanh chóng · Đáng tin cậy</div>
            <p className="sv-quote-body">
              Giải pháp quản lý tài khoản chuyên nghiệp được hàng ngàn người dùng tin tưởng.
            </p>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="sv-footer">
        <div className="sv-foot-left">
          <span className="sv-foot-pill"><FiLock /> HTTPS Secure</span>
          <span className="sv-foot-pill"><FiShield /> AES-256 Encrypted</span>
          <span className="sv-foot-pill"><FiCheck /> GDPR Compliant</span>
        </div>
        <div className="sv-foot-right">
          <a href="#"><img src={icHeadset} alt="" /> Hỗ trợ 24/7</a>
          <a href="#"><img src={icDoc} alt="" /> Điều khoản</a>
          <a href="#"><img src={icShieldOrange} alt="" /> Chính sách bảo mật</a>
        </div>
      </footer>

      <AccountLockedModal
        show={!!lockedInfo}
        onClose={() => setLockedInfo(null)}
        email={lockedInfo?.email}
        displayName={lockedInfo?.displayName}
        reason={lockedInfo?.reason}
        lockedAt={lockedInfo?.lockedAt}
      />
    </div>
  );
};

export default LoginPage;
