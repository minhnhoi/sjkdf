import React, { useEffect, useMemo, useState } from 'react';
import { FiCopy, FiCheck, FiClock, FiRefreshCw, FiShield } from 'react-icons/fi';

/**
 * Hiển thị mã TOTP hiện tại. Client tự đồng bộ theo server epoch để tránh
 * lệch giờ máy user: khi timer về 0 sẽ tự gọi onRefresh() lấy mã mới.
 * `data`: { code, period, epoch, remaining, label }
 */
const TwofaChip = ({ data, onRefresh, onClose, onCopied, refreshing }) => {
  const period = Math.max(15, data?.period || 30);
  const initialRemaining = Math.max(0, Math.min(period, data?.remaining ?? period));
  const anchor = useMemo(() => Date.now(), [data?.epoch, data?.code]);
  const [remaining, setRemaining] = useState(initialRemaining);
  const [copied, setCopied] = useState(false);

  useEffect(() => { setRemaining(initialRemaining); }, [initialRemaining, anchor]);

  useEffect(() => {
    const id = setInterval(() => {
      const elapsed = Math.floor((Date.now() - anchor) / 1000);
      const left = Math.max(0, initialRemaining - elapsed);
      setRemaining(left);
      if (left === 0 && !refreshing) {
        // hết chu kỳ TOTP -> tự lấy mã mới
        onRefresh && onRefresh();
      }
    }, 500);
    return () => clearInterval(id);
  }, [anchor, initialRemaining, onRefresh, refreshing]);

  if (!data?.code) return null;

  const pct = remaining / period;
  const R = 9;
  const C = 2 * Math.PI * R;
  const dash = C * pct;
  const ringColor = pct < 0.25 ? 'var(--u-danger)' : pct < 0.5 ? 'var(--warning-color)' : '#8b5cf6';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(data.code);
      setCopied(true);
      onCopied && onCopied();
      setTimeout(() => setCopied(false), 1500);
    } catch (_) {}
  };

  return (
    <div className="otp-chip otp-chip--live otp-chip--twofa" role="group" aria-label="2FA code" style={{ borderColor: 'rgba(139,92,246,0.5)' }}>
      <div className="otp-chip__row">
        <div className="otp-chip__code" onClick={copy} title="Bấm để sao chép mã 2FA">
          {data.code.split('').map((d, i) => (
            <span key={i} className="otp-chip__digit" style={{ color: '#5b21b6' }}>{d}</span>
          ))}
        </div>
        <div className="otp-chip__timerwrap" title="Chu kỳ 2FA còn lại">
          <svg className="otp-chip__ring" width="24" height="24" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r={R} className="otp-chip__ring-bg" />
            <circle cx="12" cy="12" r={R} className="otp-chip__ring-fg"
              style={{ stroke: ringColor, strokeDasharray: C, strokeDashoffset: C - dash }} />
          </svg>
        </div>
      </div>
      <div className="otp-chip__meta">
        <span className="otp-chip__from" title={data.label || '2FA'}>
          <FiShield size={12} style={{ marginRight: 4 }} />
          {data.label || '2FA (TOTP)'}
        </span>
        <span className="otp-chip__timer">
          <FiClock size={12} /> {String(remaining).padStart(2, '0')}s
        </span>
        <button type="button" className="otp-chip__copy" onClick={copy}
          style={{ background: 'linear-gradient(135deg,#8b5cf6,#6d28d9)' }}>
          {copied ? (<><FiCheck /> Đã copy</>) : (<><FiCopy /> Copy</>)}
        </button>
        {onRefresh && (
          <button type="button" className="otp-chip__copy" onClick={onRefresh} disabled={refreshing}
            title="Lấy mã 2FA mới ngay"
            style={{ background: 'transparent', color: '#6d28d9', border: '1px solid rgba(139,92,246,0.5)' }}>
            <FiRefreshCw />
          </button>
        )}
        {onClose && (
          <button type="button" className="otp-chip__copy" onClick={onClose}
            title="Ẩn mã 2FA"
            style={{ background: 'transparent', color: '#6b7280', border: '1px solid var(--border-color)' }}>
            Ẩn
          </button>
        )}
      </div>
    </div>
  );
};

export default TwofaChip;