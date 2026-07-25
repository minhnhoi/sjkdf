import React, { useEffect, useMemo, useState } from 'react';
import { FiCopy, FiCheck, FiClock, FiAlertTriangle } from 'react-icons/fi';

/**
 * OTP chip with a real validity countdown.
 *
 * The OTP is valid for `ttl` seconds (configured per-service, default 600s = 10 min).
 * The clock starts from the moment the OTP email was received (`otp.receivedAt`),
 * falling back to when we fetched it. When the timer hits zero the code is
 * considered expired: it dims, gets struck through and copying is disabled.
 */
const OtpChip = ({ otp, ttl = 600, onCopied }) => {
  const startMs = useMemo(() => {
    const src = otp?.receivedAt || otp?.fetchedAt;
    const t = src ? new Date(src).getTime() : Date.now();
    return Number.isNaN(t) ? Date.now() : t;
  }, [otp?.receivedAt, otp?.fetchedAt]);

  const total = Math.max(1, ttl);
  const [remaining, setRemaining] = useState(total);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const tick = () => {
      const left = Math.max(0, total - Math.floor((Date.now() - startMs) / 1000));
      setRemaining(left);
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [startMs, total]);

  if (!otp?.code) return null;

  const expired = remaining <= 0;
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');

  // progress ring
  const R = 9;
  const C = 2 * Math.PI * R;
  const pct = remaining / total;
  const dash = C * pct;
  const ringColor = expired
    ? 'var(--u-danger)'
    : pct < 0.25
      ? 'var(--warning-color)'
      : 'var(--u-ok)';

  const copy = async () => {
    if (expired) return;
    try {
      await navigator.clipboard.writeText(otp.code);
      setCopied(true);
      onCopied && onCopied();
      setTimeout(() => setCopied(false), 1500);
    } catch (_) {}
  };

  return (
    <div className={`otp-chip ${expired ? 'otp-chip--expired' : 'otp-chip--live'}`} role="group" aria-label="OTP">
      <div className="otp-chip__row">
        <div className="otp-chip__code" onClick={copy} title={expired ? 'OTP đã hết hạn' : 'Bấm để sao chép'}>
          {otp.code.split('').map((d, i) => (
            <span key={i} className="otp-chip__digit">{d}</span>
          ))}
        </div>

        <div className="otp-chip__timerwrap" title={expired ? 'OTP đã hết hạn' : 'Thời gian OTP còn hiệu lực'}>
          <svg className="otp-chip__ring" width="24" height="24" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r={R} className="otp-chip__ring-bg" />
            <circle
              cx="12" cy="12" r={R}
              className="otp-chip__ring-fg"
              style={{ stroke: ringColor, strokeDasharray: C, strokeDashoffset: C - dash }}
            />
          </svg>
        </div>
      </div>

      <div className="otp-chip__meta">
        <span className="otp-chip__from" title={otp.subject}>{otp.from || 'IMAP'}</span>
        {expired ? (
          <span className="otp-chip__timer otp-chip__timer--dead">
            <FiAlertTriangle size={12} /> Hết hạn
          </span>
        ) : (
          <span className="otp-chip__timer">
            <FiClock size={12} /> {mm}:{ss}
          </span>
        )}
        <button type="button" className="otp-chip__copy" onClick={copy} disabled={expired}>
          {copied ? (<><FiCheck /> Đã copy</>) : (<><FiCopy /> Copy</>)}
        </button>
      </div>
    </div>
  );
};

export default OtpChip;
