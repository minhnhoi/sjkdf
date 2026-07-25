/**
 * OAuthCallbackPage (v5)
 *
 * BỎ HOÀN TOÀN bước nhập OTP. Sau khi backend OAuth thành công, redirect về đây
 * với ?token=<accessToken>&provider=<p>. Trang này:
 *   1. Lưu token vào localStorage.
 *   2. Reload sang /#/dashboard để AuthContext fetchProfile bằng token mới.
 * Nếu có ?error=<code> → hiển thị thông báo lỗi và tự chuyển về /#/login.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { FiShield, FiArrowLeft, FiAlertTriangle, FiCheckCircle } from 'react-icons/fi';
import { AuthLeftPanel, AuthRightPanel } from '../components/auth/AuthSidePanels';
import '../styles/auth.css';

const IMG = (name) => `${import.meta.env.BASE_URL}images/${name}`;
const spaceBg     = IMG('space-bg.png');
const logoShield  = IMG('logo-shield.png');
const brandBanner = IMG('brand-login.png');

const providerLabel = (p) => {
  const k = (p || '').toLowerCase();
  if (k === 'google')   return 'Google';
  if (k === 'facebook') return 'Facebook';
  if (k === 'apple')    return 'Apple';
  return 'mạng xã hội';
};

const errorLabel = (code) => {
  if (!code) return '';
  if (code.startsWith('facebook_account_too_new')) {
    const m = code.match(/(\d+)d$/);
    const d = m ? m[1] : '?';
    return `Tài khoản Facebook của bạn mới ${d} ngày. Hệ thống chỉ chấp nhận tài khoản đã tạo trên 60 ngày để đảm bảo an toàn.`;
  }
  switch (code) {
    case 'facebook_account_age_unknown':
    case 'facebook_age_check_failed':
      return 'Không xác định được thời điểm tạo tài khoản Facebook. Vui lòng dùng phương thức đăng nhập khác.';
    case 'google_not_configured':
    case 'facebook_not_configured':
      return 'Nhà cung cấp OAuth chưa được cấu hình phía server.';
    case 'account_disabled':
      return 'Tài khoản đã bị vô hiệu hoá.';
    case 'email_missing':
      return 'Tài khoản mạng xã hội không chia sẻ email. Không thể đăng nhập.';
    case 'no_user':
    case 'server_error':
    default:
      return 'Đăng nhập OAuth thất bại. Vui lòng thử lại.';
  }
};

const Shell = ({ children, badgeText = 'XÁC THỰC OAUTH' }) => (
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
        <FiShield /> <span>{badgeText}</span>
      </div>
    </header>
    <main className="sv-grid">
      <AuthLeftPanel variant="oauth" />
      <section className="sv-col-center">
        <div className="sv-card">
          <div className="sv-card-head">
            <img className="sv-card-banner" src={brandBanner} alt="Secure Vault — OAuth" />
            <div className="sv-progress"><span style={{ width: '100%' }} /></div>
          </div>
          {children}
        </div>
      </section>
      <AuthRightPanel variant="oauth" />
    </main>
  </div>
);

const OAuthCallbackPage = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const params = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const token = params.get('token');
  const provider = params.get('provider') || '';
  const error = params.get('error');

  const [status, setStatus] = useState(token ? 'success' : (error ? 'error' : 'processing'));
  const [countdown, setCountdown] = useState(error ? 4 : 2);

  useEffect(() => {
    if (token) {
      localStorage.setItem('token', token);
      // Điều hướng cứng để AuthContext chạy lại fetchProfile với token mới.
      const t = setTimeout(() => {
        window.location.replace(`${window.location.pathname}#/dashboard`);
        window.location.reload();
      }, 800);
      return () => clearTimeout(t);
    }
    if (error) {
      const iv = setInterval(() => setCountdown((c) => (c > 0 ? c - 1 : 0)), 1000);
      const t = setTimeout(() => navigate('/login', { replace: true }), 4000);
      return () => { clearInterval(iv); clearTimeout(t); };
    }
    // Không token, không error → về login
    const t = setTimeout(() => navigate('/login', { replace: true }), 1500);
    return () => clearTimeout(t);
  }, [token, error, navigate]);

  if (status === 'error' || (!token && error)) {
    return (
      <Shell badgeText="OAUTH THẤT BẠI">
        <div className="sv-card-body">
          <div className="sv-title-row">
            <h1 className="sv-title">Không thể đăng nhập</h1>
            <p className="sv-sub">Đăng nhập bằng {providerLabel(provider)} chưa thành công.</p>
          </div>
          <div className="sv-notice sv-notice-error">
            <FiAlertTriangle />
            <div>
              <strong>Chi tiết:</strong>
              <div>{errorLabel(error)}</div>
            </div>
          </div>
          <div className="sv-actions">
            <Link to="/login" className="sv-btn sv-btn-primary">
              <FiArrowLeft /> Quay lại đăng nhập ({countdown}s)
            </Link>
          </div>
        </div>
      </Shell>
    );
  }

  return (
    <Shell badgeText="ĐĂNG NHẬP THÀNH CÔNG">
      <div className="sv-card-body">
        <div className="sv-title-row">
          <h1 className="sv-title">Đăng nhập {providerLabel(provider)} thành công</h1>
          <p className="sv-sub">Đang chuyển hướng vào trang quản trị…</p>
        </div>
        <div className="sv-notice sv-notice-success">
          <FiCheckCircle />
          <div>Xác thực đã hoàn tất. Vui lòng chờ trong giây lát.</div>
        </div>
      </div>
    </Shell>
  );
};

export default OAuthCallbackPage;
