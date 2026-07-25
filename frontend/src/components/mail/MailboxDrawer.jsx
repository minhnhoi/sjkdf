import React, { useEffect, useRef, useState } from 'react';
import { Offcanvas, Spinner, Button, Form, Collapse } from 'react-bootstrap';
import {
  FiRefreshCw, FiMail, FiSearch, FiFilter, FiArrowLeft, FiCopy, FiCheck,
} from 'react-icons/fi';
import { accountsApi } from '../../api/accounts';
import { useAuth } from '../../context/AuthContext';
import UserAvatar from '../common/UserAvatar';

const initials = (str) => (str || '?').trim().charAt(0).toUpperCase();
const hueFor = (s) => {
  let h = 0; for (let i = 0; i < (s || '').length; i++) h = (h * 31 + s.charCodeAt(i)) & 0xffff;
  return h % 360;
};

const timeShort = (d) => {
  if (!d) return '';
  const dt = new Date(d);
  const diff = (Date.now() - dt.getTime()) / 1000;
  if (diff < 60) return 'vừa xong';
  if (diff < 3600) return `${Math.floor(diff/60)} phút`;
  if (diff < 86400) return `${Math.floor(diff/3600)} giờ`;
  return dt.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
};

const formatDate = (d) => {
  if (!d) return '';
  const dt = new Date(d);
  return dt.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

function extractOtp(text) {
  if (!text) return '';
  const near = text.match(/(otp|code|verification|verify|mã|xác thực|passcode)[^\d]{0,20}(\d{4,8})/i);
  if (near) return near[2];
  const any = text.match(/\b(\d{4,8})\b/);
  return any ? any[1] : '';
}

const MailboxDrawer = ({ show, onHide, account }) => {
  const { user, isAdmin } = useAuth();
  const [loading, setLoading] = useState(false);
  const [mails, setMails] = useState([]);
  const [err, setErr] = useState('');
  const [query, setQuery] = useState('');

  // Admin sender-whitelist filter (multiline). Not persisted.
  const [showAdminFilter, setShowAdminFilter] = useState(false);
  const [sendersInput, setSendersInput] = useState('');
  const [appliedSenders, setAppliedSenders] = useState('');

  // Inline mail viewer
  const [openUid, setOpenUid] = useState(null);
  const [mail, setMail] = useState(null);
  const [mailLoading, setMailLoading] = useState(false);
  const [mailErr, setMailErr] = useState('');
  const [copiedOtp, setCopiedOtp] = useState(false);
  const iframeRef = useRef(null);

  const load = async (sendersOverride) => {
    if (!account) return;
    setLoading(true); setErr('');
    try {
      const senders = sendersOverride !== undefined ? sendersOverride : appliedSenders;
      const r = await accountsApi.listMails(account._id, { limit: 50, senders: senders || undefined });
      setMails(r.mails || []);
    } catch (e) {
      setErr(e.response?.data?.message || e.message);
    } finally { setLoading(false); }
  };

  useEffect(() => {
    if (show) {
      setOpenUid(null); setMail(null); setMailErr('');
      load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, account?._id]);

  // Fetch mail body when opening
  useEffect(() => {
    if (!openUid || !account?._id) { setMail(null); return; }
    setMail(null); setMailErr(''); setMailLoading(true);
    accountsApi.getMail(account._id, openUid)
      .then(r => setMail(r.mail))
      .catch(e => setMailErr(e.response?.data?.message || e.message))
      .finally(() => setMailLoading(false));
  }, [openUid, account?._id]);

  // Render HTML iframe when mail loaded
  useEffect(() => {
    if (!mail || !iframeRef.current) return;
    const doc = `<!doctype html><html><head><meta charset="utf-8">
      <base target="_blank">
      <style>
        html,body{margin:0;padding:14px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1f2328;background:#fff;line-height:1.55;font-size:14px;}
        a{color:#0b57d0;} img{max-width:100%;height:auto;} table{max-width:100%;}
      </style></head><body>${mail.html || `<pre>${(mail.text || '').replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c]))}</pre>`}</body></html>`;
    iframeRef.current.srcdoc = doc;
  }, [mail]);

  const filtered = mails.filter(m => {
    if (!query) return true;
    const q = query.toLowerCase();
    return (m.subject || '').toLowerCase().includes(q)
        || (m.from?.name || '').toLowerCase().includes(q)
        || (m.from?.address || '').toLowerCase().includes(q);
  });

  const applyAdminFilter = () => {
    const cleaned = sendersInput.split(/\r?\n|,/).map(x => x.trim()).filter(Boolean).join('\n');
    setAppliedSenders(cleaned);
    load(cleaned);
  };
  const clearAdminFilter = () => {
    setSendersInput(''); setAppliedSenders('');
    load('');
  };

  const otp = mail && extractOtp(`${mail.subject}\n${mail.text || ''}`);
  const copyOtp = async () => {
    if (!otp) return;
    try { await navigator.clipboard.writeText(otp); setCopiedOtp(true); setTimeout(()=>setCopiedOtp(false),1500); } catch(_){}
  };

  const inViewer = !!openUid;

  return (
    <Offcanvas show={show} onHide={onHide} placement="end" className="mail-drawer">
      <Offcanvas.Header className="mail-drawer__head">
        <div className="d-flex align-items-center gap-2 w-100">
          {inViewer ? (
            <button className="mail-drawer__icon-btn" onClick={() => setOpenUid(null)} title="Quay lại hộp thư">
              <FiArrowLeft/>
            </button>
          ) : (
            <UserAvatar
              src={user?.avatar}
              name={user?.displayName || user?.email}
              role={isAdmin ? 'admin' : 'user'}
              size={32}
              title={user?.displayName || user?.email}
            />
          )}
          <div className="flex-grow-1">
            <div className="mail-drawer__title">
              {inViewer ? (mail?.subject || (mailLoading ? 'Đang tải…' : 'Mail')) : 'Hộp thư'}
            </div>
            <div className="mail-drawer__sub">{account?.imap?.user || account?.label}</div>
          </div>
          {!inViewer && (
            <>
              {isAdmin && (
                <button
                  className={`mail-drawer__icon-btn ${appliedSenders ? 'is-active' : ''}`}
                  onClick={() => setShowAdminFilter(v => !v)}
                  title="Bộ lọc email được phép (admin)"
                >
                  <FiFilter/>
                </button>
              )}
              <button className="mail-drawer__icon-btn" onClick={() => load()} disabled={loading} title="Làm mới">
                <FiRefreshCw className={loading ? 'spin' : ''}/>
              </button>
            </>
          )}
          {inViewer && otp && (
            <button className={`mail-overlay__otp ${copiedOtp ? 'is-copied' : ''}`} onClick={copyOtp}>
              {copiedOtp ? <FiCheck/> : <FiCopy/>} {copiedOtp ? 'Đã copy' : `OTP: ${otp}`}
            </button>
          )}
          <button className="mail-drawer__icon-btn" onClick={onHide} title="Đóng">✕</button>
        </div>
      </Offcanvas.Header>

      {!inViewer && (
        <>
          {isAdmin && (
            <Collapse in={showAdminFilter}>
              <div>
                <div className="mail-drawer__adminfilter">
                  <div className="small fw-semibold mb-1 d-flex align-items-center gap-1">
                    <FiFilter/> Chỉ hiện mail từ các địa chỉ (mỗi dòng 1 địa chỉ)
                  </div>
                  <Form.Control
                    as="textarea"
                    rows={3}
                    placeholder={'no-reply@service.com\nsecurity@service.com'}
                    value={sendersInput}
                    onChange={e => setSendersInput(e.target.value)}
                  />
                  <div className="d-flex gap-2 mt-2">
                    <Button size="sm" variant="primary" onClick={applyAdminFilter}>Áp dụng</Button>
                    <Button size="sm" variant="outline-secondary" onClick={clearAdminFilter} disabled={!appliedSenders && !sendersInput}>
                      Xoá lọc
                    </Button>
                    {appliedSenders && (
                      <span className="text-muted small align-self-center">
                        Đang lọc {appliedSenders.split('\n').filter(Boolean).length} địa chỉ
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </Collapse>
          )}
          <div className="mail-drawer__search">
            <FiSearch/>
            <input placeholder="Tìm theo tiêu đề, người gửi…" value={query} onChange={e => setQuery(e.target.value)}/>
          </div>
        </>
      )}

      <Offcanvas.Body className={`mail-drawer__body ${inViewer ? 'mail-drawer__body--viewer' : ''}`}>
        {!inViewer && (
          <>
            {!isAdmin && (
              <div className="mail-drawer__notice">
                Bạn đang xem hộp thư ở chế độ khách — chỉ hiển thị các email nhận trong hôm nay.
              </div>
            )}
            {loading && (
              <div className="text-center py-5"><Spinner animation="border" size="sm"/> Đang tải mail…</div>
            )}
            {!!err && !loading && (
              <div className="mail-drawer__error">
                <p className="mb-2">{err}</p>
                <Button size="sm" variant="outline-primary" onClick={() => load()}>Thử lại</Button>
              </div>
            )}
            {!loading && !err && filtered.length === 0 && (
              <div className="mail-drawer__empty">Không có email phù hợp.</div>
            )}
            <ul className="mail-list">
              {filtered.map(m => (
                <li key={m.uid}
                    className={`mail-item ${m.unread ? 'mail-item--unread' : ''}`}
                    onClick={() => setOpenUid(m.uid)}>
                  <div className="mail-item__avatar" style={{ backgroundColor: `hsl(${hueFor(m.from?.address || m.from?.name)}, 60%, 55%)` }}>
                    {initials(m.from?.name || m.from?.address)}
                  </div>
                  <div className="mail-item__body">
                    <div className="mail-item__row1">
                      <span className="mail-item__from">{m.from?.name || m.from?.address || 'Không rõ'}</span>
                      <span className="mail-item__time">{timeShort(m.date)}</span>
                    </div>
                    <div className="mail-item__subject">{m.subject}</div>
                  </div>
                  {m.unread && <span className="mail-item__dot"/>}
                </li>
              ))}
            </ul>
          </>
        )}

        {inViewer && (
          <div className="mail-inline">
            {mailLoading && <div className="text-center py-5"><Spinner animation="border" size="sm"/> Đang tải nội dung…</div>}
            {mailErr && (
              <div className="mail-drawer__error">
                <p>{mailErr}</p>
                <Button size="sm" onClick={() => setOpenUid(null)}>Quay lại</Button>
              </div>
            )}
            {!mailLoading && !mailErr && mail && (
              <>
                <div className="mail-inline__meta">
                  <div
                    className="mail-overlay__avatar"
                    style={{ backgroundColor: `hsl(${hueFor(mail.from?.address)}, 60%, 55%)` }}
                  >{initials(mail.from?.name || mail.from?.address)}</div>
                  <div className="flex-grow-1 min-w-0">
                    <div className="mail-inline__from">
                      <strong>{mail.from?.name || mail.from?.address}</strong>
                      {mail.from?.name && <span className="text-muted"> &lt;{mail.from.address}&gt;</span>}
                    </div>
                    <div className="mail-inline__to">
                      đến {(mail.to || []).map(t => t.address).join(', ') || 'bạn'}
                    </div>
                  </div>
                  <div className="mail-inline__date">{formatDate(mail.date)}</div>
                </div>
                <iframe
                  ref={iframeRef}
                  title="Nội dung mail"
                  className="mail-inline__iframe"
                  sandbox="allow-same-origin allow-popups"
                  referrerPolicy="no-referrer"
                />
              </>
            )}
          </div>
        )}
      </Offcanvas.Body>
    </Offcanvas>
  );
};

export default MailboxDrawer;
