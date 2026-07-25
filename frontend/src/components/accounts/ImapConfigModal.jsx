import React, { useEffect, useState } from 'react';
import { Modal, Form, Button, Alert, Spinner } from 'react-bootstrap';
import { FiCheckCircle, FiAlertTriangle, FiShield, FiTrash2 } from 'react-icons/fi';
import { accountsApi } from '../../api/accounts';

const PRESETS = {
  gmail:   { host: 'imap.gmail.com',           port: 993, secure: true, note: 'Với Gmail cần dùng App Password (myaccount.google.com/apppasswords).' },
  outlook: { host: 'outlook.office365.com',    port: 993, secure: true, note: 'Cần bật IMAP trong cài đặt Outlook / Microsoft 365.' },
  yahoo:   { host: 'imap.mail.yahoo.com',      port: 993, secure: true, note: 'Yahoo cũng cần App Password.' },
  icloud:  { host: 'imap.mail.me.com',         port: 993, secure: true, note: 'iCloud yêu cầu App-Specific Password.' },
  custom:  { host: '', port: 993, secure: true, note: '' },
};

const ImapConfigModal = ({ show, onHide, account, service, onSaved }) => {
  const [preset, setPreset] = useState('gmail');
  const [form, setForm] = useState({
    host: '', port: 993, secure: true, user: '', password: '',
    otpAllowedSenders: '', otpConditionalEmails: '',
  });
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null); // { ok, message }

  // ---- 2FA (TOTP) ----
  // Chỉ hiển thị khi service đã bật twofaEnabled. Secret nằm mã hoá trong DB,
  // không bao giờ trả về client — nên input luôn để trống, admin nhập lại khi
  // muốn đổi. Label là ghi chú tuỳ chọn (vd "Google Authenticator").
  const showTwofa = service?.settings?.twofaEnabled === true;
  const [twofa, setTwofa] = useState({ secret: '', label: '' });
  const [twofaBusy, setTwofaBusy] = useState(false);
  const [twofaStatus, setTwofaStatus] = useState(null); // { ok, message }
  const twofaConfigured = !!account?.twofa?.configured;

  // Các toggle cấp Service quyết định field nào được hiển thị & gửi lên server.
  // Mặc định: sender=on (giữ tương thích cũ), conditional=off.
  const showAllowedSenders   = service?.settings?.otpAllowedSendersEnabled   !== false;
  const showConditionalEmail = service?.settings?.otpConditionalEmailEnabled === true;

  // Reset form MỖI KHI modal mở ra cho một tài khoản — đảm bảo cấu hình IMAP
  // của mỗi account là độc lập, không dính state của account mở trước đó.
  useEffect(() => {
    if (!show || !account) return;
    const host = account.imap?.host || '';
    const p = host.includes('gmail') ? 'gmail'
      : host.includes('outlook') || host.includes('office365') ? 'outlook'
      : host.includes('yahoo') ? 'yahoo'
      : host.includes('me.com') || host.includes('icloud') ? 'icloud'
      : host ? 'custom' : 'gmail';
    setPreset(p);
    setForm({
      host: account.imap?.host || PRESETS[p].host,
      port: account.imap?.port || 993,
      secure: account.imap?.secure !== false,
      user: account.imap?.user || account.identifier || '',
      password: '', // luôn để trống, không mang mật khẩu account khác sang
      otpAllowedSenders: (account.imap?.otpAllowedSenders || []).join('\n'),
      otpConditionalEmails: (account.imap?.otpConditionalEmails || []).join('\n'),
    });
    setStatus(null);
    setTesting(false);
    setSaving(false);
    setTwofa({ secret: '', label: account?.twofa?.label || '' });
    setTwofaStatus(null);
    setTwofaBusy(false);
  }, [show, account?._id, account?.imap?.host, account?.imap?.port, account?.imap?.secure, account?.imap?.user, account?.imap?.otpAllowedSenders, account?.imap?.otpConditionalEmails]);

  const applyPreset = (key) => {
    setPreset(key);
    const p = PRESETS[key];
    setForm(f => ({ ...f, host: p.host, port: p.port, secure: p.secure }));
  };

  // Chỉ gửi các trường lọc mà service đang bật; nếu service tắt, gửi rỗng để
  // xoá cấu hình cũ (đồng bộ với semantic "tắt = cho phép tất cả").
  const buildPayload = () => ({
    host: form.host,
    port: form.port,
    secure: form.secure,
    user: form.user,
    password: form.password,
    otpAllowedSenders:    showAllowedSenders   ? form.otpAllowedSenders    : '',
    otpConditionalEmails: showConditionalEmail ? form.otpConditionalEmails : '',
  });

  const handleTest = async () => {
    setTesting(true); setStatus(null);
    try {
      const r = await accountsApi.testImap(account._id, buildPayload());
      setStatus({ ok: true, message: r.message });
    } catch (e) {
      setStatus({ ok: false, message: e.response?.data?.message || e.message });
    } finally { setTesting(false); }
  };

  const handleSave = async () => {
    setSaving(true); setStatus(null);
    try {
      await accountsApi.saveImap(account._id, buildPayload());
      onSaved && onSaved();
      onHide();
    } catch (e) {
      setStatus({ ok: false, message: e.response?.data?.message || e.message });
    } finally { setSaving(false); }
  };

  const handleSaveTwofa = async () => {
    setTwofaBusy(true); setTwofaStatus(null);
    try {
      const r = await accountsApi.saveTwofa(account._id, {
        secret: twofa.secret,
        label: twofa.label,
      });
      setTwofaStatus({ ok: true, message: 'Đã lưu cấu hình 2FA' });
      setTwofa((f) => ({ ...f, secret: '' })); // xoá input secret sau khi lưu
      onSaved && onSaved();
      // Cập nhật cờ configured cục bộ mà không đóng modal — admin có thể tiếp
      // tục chỉnh IMAP hoặc nhấn Đóng.
      if (account && account.twofa) {
        account.twofa.configured = !!r?.twofa?.configured;
        account.twofa.label = r?.twofa?.label || '';
      }
    } catch (e) {
      setTwofaStatus({ ok: false, message: e.response?.data?.message || e.message });
    } finally { setTwofaBusy(false); }
  };

  const handleClearTwofa = async () => {
    if (!twofaConfigured) return;
    setTwofaBusy(true); setTwofaStatus(null);
    try {
      await accountsApi.saveTwofa(account._id, { clear: true });
      setTwofaStatus({ ok: true, message: 'Đã xoá cấu hình 2FA' });
      setTwofa({ secret: '', label: '' });
      if (account && account.twofa) {
        account.twofa.configured = false;
        account.twofa.label = '';
      }
      onSaved && onSaved();
    } catch (e) {
      setTwofaStatus({ ok: false, message: e.response?.data?.message || e.message });
    } finally { setTwofaBusy(false); }
  };

  if (!account) return null;

  return (
    <Modal show={show} onHide={onHide} centered>
      <div className="custom-card p-4">
        <Modal.Header closeButton className="border-0 pb-0">
          <Modal.Title className="h5 fw-bold">Cấu hình IMAP · {account.label}</Modal.Title>
        </Modal.Header>
        <Modal.Body className="py-3">
          <div className="d-flex gap-2 flex-wrap mb-3">
            {Object.keys(PRESETS).map(k => (
              <button
                key={k}
                type="button"
                className={`preset-pill ${preset === k ? 'is-active' : ''}`}
                onClick={() => applyPreset(k)}
              >{k}</button>
            ))}
          </div>

          {PRESETS[preset]?.note && (
            <Alert variant="warning" className="py-2 small mb-3">
              <FiAlertTriangle className="me-1"/> {PRESETS[preset].note}
            </Alert>
          )}

          <div className="row g-2">
            <div className="col-8">
              <Form.Label className="small fw-semibold">Host</Form.Label>
              <Form.Control value={form.host} onChange={e => setForm({...form, host: e.target.value})}/>
            </div>
            <div className="col-4">
              <Form.Label className="small fw-semibold">Port</Form.Label>
              <Form.Control type="number" value={form.port} onChange={e => setForm({...form, port: Number(e.target.value)})}/>
            </div>
            <div className="col-12">
              <Form.Check
                type="switch" id="imap-secure" label="TLS (SSL)"
                checked={form.secure}
                onChange={e => setForm({...form, secure: e.target.checked})}
              />
            </div>
            <div className="col-12">
              <Form.Label className="small fw-semibold">Email / Username</Form.Label>
              <Form.Control value={form.user} onChange={e => setForm({...form, user: e.target.value})} placeholder="you@gmail.com"/>
            </div>
            <div className="col-12">
              <Form.Label className="small fw-semibold">Password / App Password</Form.Label>
              <Form.Control type="password" value={form.password} onChange={e => setForm({...form, password: e.target.value})}
                placeholder={account.imap?.configured ? '••••••• (đã lưu, nhập lại nếu muốn đổi)' : 'App password'}/>
            </div>

            {showAllowedSenders && (
              <div className="col-12">
                <Form.Label className="small fw-semibold">Email gửi OTP được phép</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={4}
                  value={form.otpAllowedSenders}
                  onChange={e => setForm({...form, otpAllowedSenders: e.target.value})}
                  placeholder={'no-reply@example.com\nsecurity@example.com'}
                />
                <Form.Text className="text-muted small">
                  Mỗi dòng một địa chỉ. Khi có danh sách này, Get OTP chỉ lấy mã từ đúng các địa chỉ gửi đó; Get Mail vẫn xem toàn bộ hộp thư.
                  Để trống = cho phép mọi địa chỉ gửi.
                </Form.Text>
              </div>
            )}

            {showConditionalEmail && (
              <div className="col-12">
                <Form.Label className="small fw-semibold">Email điều kiện (người nhận)</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={3}
                  value={form.otpConditionalEmails}
                  onChange={e => setForm({...form, otpConditionalEmails: e.target.value})}
                  placeholder={'abc@gmail.com'}
                />
                <Form.Text className="text-muted small">
                  Mỗi dòng một địa chỉ. Get OTP chỉ trả về mã khi người nhận (To) khớp với danh sách này
                  (tự động bỏ +tag; Gmail còn bỏ luôn dấu chấm — ví dụ <code>a.bc+001@gmail.com</code> khớp <code>abc@gmail.com</code>).
                  Kết hợp với "Email gửi OTP được phép" theo AND — cả hai điều kiện phải thỏa. Để trống = cho phép mọi người nhận.
                </Form.Text>
              </div>
            )}
          </div>

          {showTwofa && (
            <div className="mt-4 p-3 rounded" style={{ background: 'rgba(139,92,246,0.06)', border: '1px solid rgba(139,92,246,0.35)' }}>
              <div className="d-flex align-items-center gap-2 mb-2">
                <FiShield color="#8b5cf6" />
                <div className="fw-semibold">Cấu hình 2FA (TOTP)</div>
                {twofaConfigured && (
                  <span className="badge" style={{ background: 'rgba(16,185,129,0.15)', color: '#059669' }}>
                    <FiCheckCircle className="me-1" size={12} /> Đã cấu hình
                  </span>
                )}
              </div>
              <div className="text-muted small mb-2">
                Dán secret 2FA (base32, ví dụ: <code>JBSWY3DPEHPK3PXP</code>) — cùng chuỗi bạn quét QR vào Google Authenticator.
                Secret được lưu mã hoá; mỗi account có secret riêng, mã sinh <b>độc lập</b>.
              </div>
              <div className="row g-2">
                <div className="col-12">
                  <Form.Label className="small fw-semibold">Secret (base32)</Form.Label>
                  <Form.Control
                    type="password"
                    value={twofa.secret}
                    onChange={(e) => setTwofa({ ...twofa, secret: e.target.value })}
                    placeholder={twofaConfigured ? '••••••• (đã lưu, nhập lại nếu muốn đổi)' : 'JBSWY3DPEHPK3PXP'}
                    autoComplete="off"
                  />
                </div>
                <div className="col-12">
                  <Form.Label className="small fw-semibold">Ghi chú (tuỳ chọn)</Form.Label>
                  <Form.Control
                    type="text"
                    value={twofa.label}
                    onChange={(e) => setTwofa({ ...twofa, label: e.target.value })}
                    placeholder="Google Authenticator / Authy…"
                    maxLength={80}
                  />
                </div>
              </div>
              {twofaStatus && (
                <Alert variant={twofaStatus.ok ? 'success' : 'danger'} className="mt-2 py-2 small mb-0">
                  {twofaStatus.ok ? <FiCheckCircle className="me-1" /> : <FiAlertTriangle className="me-1" />}
                  {twofaStatus.message}
                </Alert>
              )}
              <div className="d-flex gap-2 mt-3">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={twofaBusy || (!twofa.secret && !twofaConfigured)}
                  onClick={handleSaveTwofa}
                >
                  {twofaBusy ? <><Spinner size="sm" animation="border" /> Đang lưu…</> : (twofaConfigured ? 'Cập nhật 2FA' : 'Lưu 2FA')}
                </Button>
                {twofaConfigured && (
                  <Button variant="outline-danger" size="sm" disabled={twofaBusy} onClick={handleClearTwofa}>
                    <FiTrash2 /> Xoá cấu hình 2FA
                  </Button>
                )}
              </div>
            </div>
          )}

          {status && (
            <Alert variant={status.ok ? 'success' : 'danger'} className="mt-3 py-2 small">
              {status.ok ? <FiCheckCircle className="me-1"/> : <FiAlertTriangle className="me-1"/>}
              {status.message}
            </Alert>
          )}
        </Modal.Body>
        <Modal.Footer className="border-0 pt-0">
          <Button variant="outline-secondary" onClick={onHide}>Đóng</Button>
          <Button variant="outline-primary" disabled={testing || !form.host || !form.user} onClick={handleTest}>
            {testing ? <><Spinner size="sm" animation="border"/> Đang kiểm tra…</> : 'Test kết nối'}
          </Button>
          <Button variant="primary" disabled={saving || !form.host || !form.user} onClick={handleSave}>
            {saving ? <><Spinner size="sm" animation="border"/> Đang lưu…</> : 'Lưu'}
          </Button>
        </Modal.Footer>
      </div>
    </Modal>
  );
};

export default ImapConfigModal;
