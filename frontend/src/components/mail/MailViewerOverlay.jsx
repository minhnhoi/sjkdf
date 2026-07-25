import React, { useEffect, useState, useRef } from 'react';
import { Spinner, Button } from 'react-bootstrap';
import { FiX, FiCopy, FiCheck, FiExternalLink } from 'react-icons/fi';
import { accountsApi } from '../../api/accounts';

const initials = (str) => (str || '?').trim().charAt(0).toUpperCase();
const hueFor = (s) => { let h=0; for (let i=0;i<(s||'').length;i++) h=(h*31+s.charCodeAt(i))&0xffff; return h%360; };

function extractOtp(text) {
  if (!text) return '';
  const near = text.match(/(otp|code|verification|verify|mã|xác thực|passcode)[^\d]{0,20}(\d{4,8})/i);
  if (near) return near[2];
  const any = text.match(/\b(\d{4,8})\b/);
  return any ? any[1] : '';
}

const formatDate = (d) => {
  if (!d) return '';
  const dt = new Date(d);
  return dt.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const MailViewerOverlay = ({ show, onHide, accountId, uid }) => {
  const [loading, setLoading] = useState(false);
  const [mail, setMail] = useState(null);
  const [err, setErr] = useState('');
  const [copiedOtp, setCopiedOtp] = useState(false);
  const iframeRef = useRef(null);

  useEffect(() => {
    if (!show || !accountId || !uid) return;
    setMail(null); setErr(''); setLoading(true);
    accountsApi.getMail(accountId, uid)
      .then(r => setMail(r.mail))
      .catch(e => setErr(e.response?.data?.message || e.message))
      .finally(() => setLoading(false));
  }, [show, accountId, uid]);

  useEffect(() => {
    if (!show) return;
    const onKey = (e) => { if (e.key === 'Escape') onHide(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [show, onHide]);

  // Compose iframe srcDoc when mail loads
  useEffect(() => {
    if (!mail || !iframeRef.current) return;
    const doc = `<!doctype html><html><head><meta charset="utf-8">
      <base target="_blank">
      <style>
        html,body{margin:0;padding:16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1f2328;background:#fff;line-height:1.55;}
        a{color:#0b57d0;}
        img{max-width:100%;height:auto;}
        table{max-width:100%;}
      </style></head><body>${mail.html || `<pre>${(mail.text || '').replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c]))}</pre>`}</body></html>`;
    iframeRef.current.srcdoc = doc;
  }, [mail]);

  if (!show) return null;
  const otp = mail && extractOtp(`${mail.subject}\n${mail.text || ''}`);
  const from = mail?.from;

  const copyOtp = async () => {
    if (!otp) return;
    try { await navigator.clipboard.writeText(otp); setCopiedOtp(true); setTimeout(()=>setCopiedOtp(false),1500); } catch(_){}
  };

  return (
    <div className="mail-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onHide(); }}>
      <div className="mail-overlay__panel" role="dialog" aria-modal="true">
        <div className="mail-overlay__topbar">
          <div className="d-flex align-items-center gap-2">
            {otp && (
              <button className={`mail-overlay__otp ${copiedOtp ? 'is-copied' : ''}`} onClick={copyOtp}>
                {copiedOtp ? <FiCheck/> : <FiCopy/>} {copiedOtp ? 'Đã copy' : `OTP: ${otp}`}
              </button>
            )}
          </div>
          <button className="mail-overlay__close" onClick={onHide} aria-label="Đóng"><FiX size={22}/></button>
        </div>

        <div className="mail-overlay__header">
          <h2 className="mail-overlay__subject">{mail?.subject || (loading ? 'Đang tải…' : '')}</h2>
          {from && (
            <div className="mail-overlay__meta">
              <div
                className="mail-overlay__avatar"
                style={{ backgroundColor: `hsl(${hueFor(from.address)}, 60%, 55%)` }}
              >{initials(from.name || from.address)}</div>
              <div className="flex-grow-1">
                <div className="mail-overlay__from">
                  <strong>{from.name || from.address}</strong>
                  {from.name && <span className="text-muted"> &lt;{from.address}&gt;</span>}
                </div>
                <div className="mail-overlay__to">
                  đến {(mail.to || []).map(t => t.address).join(', ') || 'bạn'}
                </div>
              </div>
              <div className="mail-overlay__date">{formatDate(mail.date)}</div>
            </div>
          )}
        </div>

        <div className="mail-overlay__body">
          {loading && <div className="text-center py-5"><Spinner animation="border" size="sm"/> Đang tải nội dung…</div>}
          {err && (
            <div className="mail-overlay__error">
              <p>{err}</p><Button size="sm" onClick={onHide}>Đóng</Button>
            </div>
          )}
          {!loading && !err && mail && (
            <iframe
              ref={iframeRef}
              title="Nội dung mail"
              className="mail-overlay__iframe"
              sandbox="allow-same-origin allow-popups"
              referrerPolicy="no-referrer"
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default MailViewerOverlay;
