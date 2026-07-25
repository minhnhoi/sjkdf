import React, { useEffect } from 'react';
import { FiLock, FiAlertTriangle, FiMail, FiX, FiShield, FiClock } from 'react-icons/fi';
import './accountLocked.css';

/**
 * Modal thông báo "Tài khoản bị khóa" khi login.
 * Hiệu ứng: overlay mờ + card đổ bóng gradient, viền phát sáng đỏ,
 * icon khóa nảy nhẹ, các dòng nội dung xuất hiện tuần tự.
 */
const AccountLockedModal = ({ show, onClose, email, displayName, reason, lockedAt }) => {
  useEffect(() => {
    if (!show) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [show, onClose]);

  if (!show) return null;

  const fmtDate = lockedAt ? new Date(lockedAt).toLocaleString('vi-VN') : null;

  return (
    <div className="alock-overlay" onClick={onClose} role="dialog" aria-modal="true">
      {/* Particles */}
      <div className="alock-particles" aria-hidden>
        {Array.from({ length: 24 }).map((_, i) => (
          <span key={i} style={{ '--i': i, '--d': `${(i * 173) % 100}%`, '--t': `${8 + (i % 6)}s` }} />
        ))}
      </div>

      <div className="alock-card" onClick={(e) => e.stopPropagation()}>
        <button className="alock-close" onClick={onClose} aria-label="Đóng">
          <FiX />
        </button>

        <div className="alock-halo" aria-hidden />

        <div className="alock-icon-wrap">
          <div className="alock-ring alock-ring--1" />
          <div className="alock-ring alock-ring--2" />
          <div className="alock-ring alock-ring--3" />
          <div className="alock-icon">
            <FiLock />
          </div>
        </div>

        <h2 className="alock-title">Tài khoản đã bị khóa</h2>
        <p className="alock-sub">
          <FiShield className="me-1" />
          Tài khoản của bạn hiện không thể đăng nhập. Vui lòng xem chi tiết bên dưới.
        </p>

        <div className="alock-info">
          {displayName && (
            <div className="alock-row" style={{ animationDelay: '80ms' }}>
              <span className="alock-lb">Tài khoản</span>
              <span className="alock-vl">{displayName}</span>
            </div>
          )}
          {email && (
            <div className="alock-row" style={{ animationDelay: '160ms' }}>
              <span className="alock-lb"><FiMail /> Email</span>
              <span className="alock-vl">{email}</span>
            </div>
          )}
          {fmtDate && (
            <div className="alock-row" style={{ animationDelay: '240ms' }}>
              <span className="alock-lb"><FiClock /> Thời điểm</span>
              <span className="alock-vl">{fmtDate}</span>
            </div>
          )}
        </div>

        <div className="alock-reason" style={{ animationDelay: '320ms' }}>
          <div className="alock-reason-head">
            <FiAlertTriangle /> Lí do bị khóa
          </div>
          <div className="alock-reason-body">
            {reason ? reason : 'Quản trị viên đã khóa tài khoản của bạn nhưng không cung cấp lí do cụ thể. Vui lòng liên hệ hỗ trợ để biết thêm chi tiết.'}
          </div>
        </div>

        <div className="alock-actions">
          <button className="alock-btn alock-btn--primary" onClick={onClose}>Đã hiểu</button>
          <a className="alock-btn alock-btn--ghost" href="mailto:support@example.com">
            <FiMail /> Liên hệ hỗ trợ
          </a>
        </div>

        <div className="alock-foot">
          Nếu bạn cho rằng đây là nhầm lẫn, vui lòng gửi email đến bộ phận hỗ trợ để được xem xét.
        </div>
      </div>
    </div>
  );
};

export default AccountLockedModal;
