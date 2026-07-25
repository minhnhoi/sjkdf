import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Badge, Collapse, Row, Col, Spinner, Dropdown } from 'react-bootstrap';
import {
  FiEdit, FiTrash, FiShield, FiFileText, FiChevronRight,
  FiCopy, FiUser, FiMail, FiKey, FiSettings, FiAlertCircle,
  FiCheckCircle, FiXCircle, FiLock, FiUserCheck, FiUnlock, FiChevronDown,
} from 'react-icons/fi';
import FieldValue from './FieldValue';
import OtpChip from './OtpChip';
import TwofaChip from './TwofaChip';
import ImapConfigModal from './ImapConfigModal';
import MailboxDrawer from '../mail/MailboxDrawer';
import { accountsApi } from '../../api/accounts';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { translateFieldLabel } from '../../utils/fieldLabel';
import useRealtime from '../../hooks/useRealtime';
import { REQUEST_ALL_KEY, PERMISSION_CATEGORIES, permissionLabel } from '../../utils/permissionFields';
import UsingPill from './UsingPill';

const STATUS_OPTIONS = ['active', 'inactive', 'suspended'];
const OTP_COOLDOWN_SEC = 60;
const OTP_HIDE_DELAY_MS = 10_000; // ẩn OTP 10s sau khi hết hạn

const AccountCard = ({
  account, service, onEdit, onDelete,
  onRequestAccess, onCopySuccess, onAccountChanged,
  expanded, onToggleExpand, index = 0, canManage: canManageProp,
}) => {
  const { user, isAdmin: isGlobalAdmin } = useAuth();
  const isAdmin = isGlobalAdmin || !!canManageProp;
  const { t } = useLanguage();
  const [localOpen, setLocalOpen] = useState(false);
  const isOpen = expanded !== undefined ? expanded : localOpen;
  const toggle = () => {
    if (onToggleExpand) onToggleExpand(account._id);
    else setLocalOpen(o => !o);
  };

  // ---- claim (Kho Acc) ----
  const claim = account.claim || {};
  const claimedByMe = !!(claim.userId && user && String(claim.userId) === String(user._id || user.id));
  const claimedByOther = !!(claim.userId && !claimedByMe);
  const lockedForMe = claimedByOther && !isAdmin;

  const [otpLoading, setOtpLoading] = useState(false);
  const [otp, setOtp] = useState(account.otpCache || null);
  const [otpTtl, setOtpTtl] = useState((service?.settings?.otpTtlMinutes || 10) * 60);
  const [otpErr, setOtpErr] = useState('');
  const [otpInfo, setOtpInfo] = useState(''); // thông báo trung tính (vd: "không có mã hợp lệ")
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [showImap, setShowImap] = useState(false);
  const [showMail, setShowMail] = useState(false);
  // ---- 2FA (TOTP) ----
  // State độc lập cho từng account. Click "Get 2FA" lần đầu -> fetch + show;
  // click lại -> hide. Hoàn toàn không liên can OTP mail.
  const [twofa, setTwofa] = useState(null);
  const [twofaLoading, setTwofaLoading] = useState(false);
  const [twofaErr, setTwofaErr] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimMsg, setClaimMsg] = useState('');

  const [status, setStatus] = useState(account.status || 'active');
  const [statusBusy, setStatusBusy] = useState(false);
  useEffect(() => { setStatus(account.status || 'active'); }, [account.status]);
  useEffect(() => {
    if (account.imap?.lastStatus) setImapState(account.imap.lastStatus);
    if (account.imap?.lastError !== undefined) setImapErr(account.imap.lastError || '');
  }, [account.imap?.lastStatus, account.imap?.lastError]);

  // live IMAP connection state: idle | testing | ok | fail
  const [imapState, setImapState] = useState(() => account.imap?.lastStatus || 'idle');
  const [imapErr, setImapErr] = useState(account.imap?.lastError || '');
  const testedRef = useRef(false);
  const otpHideTimerRef = useRef(null);

  const imapConfigured = !!account.imap?.configured;

  // ---- OTP / Mail feature toggles: điều khiển theo cấu hình của dịch vụ ----
  // Mặc định BẬT (chỉ ẩn khi admin tắt trong cấu hình dịch vụ)
  const otpEnabled = service?.settings?.otpEnabled !== false;
  const mailEnabled = service?.settings?.mailEnabled !== false;
  // 2FA mặc định TẮT — chỉ hiện khi admin bật ở "Cấu hình dịch vụ".
  const twofaEnabled = service?.settings?.twofaEnabled === true;
  const twofaConfigured = !!account.twofa?.configured;

  // Quyền theo từng nhóm: admin luôn có; user thường cần được admin duyệt.
  const approved = account.approvedFields || [];
  const otpAllowed = isAdmin || approved.includes('__otp__');
  const mailAllowed = isAdmin || approved.includes('__mail__');
  const twofaAllowed = isAdmin || approved.includes('__twofa__') || approved.includes('__account__');
  // Nút bị khóa (chỉ hiển thị ổ khóa đè lên) khi user chưa được cấp quyền tương ứng.
  const otpLocked = !otpAllowed;
  const mailLocked = !mailAllowed;
  const twofaLocked = !twofaAllowed;

  // Nút cấu hình/hiển thị IMAP luôn hiện khi có ít nhất một tính năng OTP/Mail bật
  const showImapButton = otpEnabled || mailEnabled;


  // ---- Realtime: tự động refresh khi có thay đổi liên quan đến account này ----
  // Chỉ join room của chính card này => server chỉ gửi các event liên quan
  // đến account._id, không còn broadcast toàn hệ thống cho mọi card.
  useRealtime({
    'accounts:changed': () => { onAccountChanged && onAccountChanged(); },
    'claim:changed':    () => { onAccountChanged && onAccountChanged(); },
    'imap:status': (p) => {
      // FIX: socket là singleton toàn app, mọi AccountCard đều đăng ký handler
      // 'imap:status' trên cùng 1 socket. Dù server chỉ emit tới room
      // account:<id>, socket này có thể đang ở nhiều room (admin mở nhiều card),
      // nên handler của mọi card sẽ fire cho MỌI event. Bắt buộc lọc theo
      // accountId để trạng thái từng account độc lập nhau.
      if (!p || String(p.accountId) !== String(account._id)) return;
      setImapState(p.state || 'idle');
      if (p.error) setImapErr(p.error); else setImapErr('');
    },
    'otp:new': (p) => {
      // Cùng lý do trên: chỉ xử lý OTP đúng của account này.
      if (!p || (p.accountId && String(p.accountId) !== String(account._id))) return;
      if (p?.otpTtl) setOtpTtl(p.otpTtl);
      setOtpErr('');
      if (p?.otp && p.otp.code) {
        setOtp(p.otp);
        setOtpInfo('');
      } else if (p?.notFound) {
        setOtp(null);
        setOtpInfo(t('otp.noValid') || 'OTP: không có mã hợp lệ');
      } else {
        setOtp(p?.otp || null);
      }
    },
  }, [account._id], { rooms: [`account:${account._id}`] });

  // Auto switch status theo IMAP (admin mới có quyền update)
  const maybeAutoStatus = async (next) => {
    if (!isAdmin) return;
    if (status === 'suspended') return; // admin đã Tạm khóa thì giữ nguyên
    if (next === status) return;
    try {
      setStatus(next);
      await accountsApi.updateStatus(account._id, next);
    } catch (_) { /* silent */ }
  };

  const runImapTest = async () => {
    if (!imapConfigured) { setImapState('idle'); return; }
    if (!isAdmin) { setImapState(account.imap?.lastStatus || 'ok'); return; } // user thường không có quyền test — tin trạng thái backend đã lưu
    setImapState('testing'); setImapErr('');
    try {
      await accountsApi.testImap(account._id);
      setImapState('ok');
      maybeAutoStatus('active');
    } catch (err) {
      setImapState('fail');
      setImapErr(err.response?.data?.message || t('imap.failed') || 'Kết nối IMAP thất bại');
      maybeAutoStatus('inactive');
    }
  };

  // KHÔNG auto-test IMAP khi mount — trạng thái đã do backend lưu chính xác
  // ở account.imap.lastStatus (được cập nhật trung thực bởi saveImap/testImap
  // của CHÍNH account này). Trước đây auto-test khi mount làm mỗi lần refetch
  // list (do socket accounts:changed) sẽ chạy lại và có thể flip trạng thái
  // các account khác không liên quan. Admin muốn kiểm tra tay thì bấm nút IMAP.
  useEffect(() => { /* no-op — trạng thái độc lập theo từng account */ }, [imapConfigured]);

  // Đếm ngược cooldown Get OTP
  useEffect(() => {
    if (otpCooldown <= 0) return;
    const id = setInterval(() => setOtpCooldown(c => Math.max(0, c - 1)), 1000);
    return () => clearInterval(id);
  }, [otpCooldown]);

  // Tự ẩn OTP 10s sau khi hết hạn
  const otpStartMs = useMemo(() => {
    const src = otp?.receivedAt || otp?.fetchedAt;
    const tm = src ? new Date(src).getTime() : (otp ? Date.now() : 0);
    return Number.isNaN(tm) ? 0 : tm;
  }, [otp]);

  useEffect(() => {
    if (otpHideTimerRef.current) { clearTimeout(otpHideTimerRef.current); otpHideTimerRef.current = null; }
    if (!otp?.code || !otpStartMs) return;
    const expireAt = otpStartMs + otpTtl * 1000;
    const hideAt = expireAt + OTP_HIDE_DELAY_MS;
    const ms = hideAt - Date.now();
    if (ms <= 0) { setOtp(null); return; }
    otpHideTimerRef.current = setTimeout(() => setOtp(null), ms);
    return () => { if (otpHideTimerRef.current) clearTimeout(otpHideTimerRef.current); };
  }, [otp, otpTtl, otpStartMs]);

  const statusDot = {
    active: 'ac-dot ac-dot--ok',
    inactive: 'ac-dot ac-dot--muted',
    suspended: 'ac-dot ac-dot--bad',
  }[status] || 'ac-dot';
  const statusLabel = t(`accounts.${status || 'active'}`);

  const fieldLabelFor = (key) => {
    const field = service?.fields?.find(f => f.fieldKey === key);
    return translateFieldLabel(field || { fieldKey: key, fieldLabel: key }, t);
  };
  const isFieldPending = (key) => account.pendingRequestFields?.includes(key);
  const isFieldApproved = (key) => account.approvedFields?.includes(key);

  const copyLabel = async (e) => {
    e.stopPropagation();
    try { await navigator.clipboard.writeText(account.label); onCopySuccess && onCopySuccess(); } catch (_) {}
  };

  const handleChangeStatus = async (next) => {
    if (next === status || statusBusy) return;
    const prev = status;
    setStatus(next); setStatusBusy(true);
    try {
      await accountsApi.updateStatus(account._id, next);
      onAccountChanged && onAccountChanged();
    } catch (err) {
      setStatus(prev);
    } finally { setStatusBusy(false); }
  };

  const handleGetOtp = async (e) => {
    e.stopPropagation();
    if (lockedForMe) return;
    if (otpLocked) { setOtpErr(t('permissions.noOtp') || 'Bạn chưa được cấp quyền Get OTP cho tài khoản này'); return; }
    if (!imapConfigured) {
      if (isAdmin) setShowImap(true);
      else setOtpErr(t('imap.notConfigured') || 'Admin chưa cấu hình OTP/Mail cho tài khoản này');
      return;
    }
    if (otpCooldown > 0) return;
    setOtpLoading(true); setOtpErr(''); setOtpInfo('');
    try {
      const r = await accountsApi.getOtp(account._id);
      if (r.otpTtl) setOtpTtl(r.otpTtl);
      setImapState('ok');
      maybeAutoStatus('active');
      setOtpCooldown(OTP_COOLDOWN_SEC); // khóa nút 60s
      if (r.otp && r.otp.code) {
        setOtp(r.otp);
        setOtpInfo('');
      } else {
        // IMAP kết nối OK nhưng chưa có mã OTP hợp lệ trong hộp thư
        setOtp(null);
        setOtpInfo(t('otp.noValid') || 'OTP: không có mã hợp lệ');
      }
    } catch (err) {
      const msg = err.response?.data?.message || t('otp.getFailed') || 'Không lấy được OTP';
      const code = err.response?.data?.code;
      if (code === 'IMAP_NOT_CONFIGURED') {
        if (isAdmin) setShowImap(true);
        else setOtpErr(t('imap.notConfigured') || 'Admin chưa cấu hình OTP/Mail cho tài khoản này');
      } else if (code === 'ALREADY_CLAIMED') setOtpErr(t('claim.alreadyOwned') || 'Tài khoản này đã có người sở hữu');
      else setOtpErr(msg);
      // Lỗi thực sự (IMAP fail, network...) -> đánh dấu inactive
      setImapState('fail');
      maybeAutoStatus('inactive');
    } finally { setOtpLoading(false); }
  };

  const handleOpenMail = (e) => {
    e.stopPropagation();
    if (lockedForMe) return;
    if (mailLocked) { setOtpErr(t('permissions.noMail') || 'Bạn chưa được cấp quyền Get Mail cho tài khoản này'); return; }
    if (!imapConfigured) {
      if (isAdmin) setShowImap(true);
      else setOtpErr(t('imap.notConfigured') || 'Admin chưa cấu hình OTP/Mail cho tài khoản này');
      return;
    }
    setShowMail(true);
  };

  // Fetch mã 2FA mới ngay (dùng khi bấm nút hoặc auto-refresh khi hết chu kỳ).
  const fetchTwofa = async () => {
    setTwofaLoading(true); setTwofaErr('');
    try {
      const r = await accountsApi.getTwofaCode(account._id);
      if (r?.twofa) setTwofa(r.twofa);
    } catch (err) {
      const msg = err.response?.data?.message || 'Không lấy được mã 2FA';
      setTwofaErr(msg);
      setTwofa(null);
    } finally { setTwofaLoading(false); }
  };

  // Toggle: click lần 1 -> hiện mã; click lần 2 -> ẩn. Độc lập với OTP mail.
  const handleGetTwofa = async (e) => {
    e.stopPropagation();
    if (lockedForMe) return;
    if (twofaLocked) { setTwofaErr('Bạn chưa được cấp quyền Get 2FA cho tài khoản này'); return; }
    if (!twofaConfigured) {
      if (isAdmin) setShowImap(true);
      else setTwofaErr('Admin chưa cấu hình 2FA cho tài khoản này');
      return;
    }
    if (twofa) { setTwofa(null); setTwofaErr(''); return; }
    await fetchTwofa();
  };

  const handleImapClick = (e) => {
    e.stopPropagation();
    if (!isAdmin) return; // user thường chỉ được xem trạng thái IMAP, không sửa
    // Luôn mở modal để chỉnh sửa dù kết nối OK hay thất bại
    setShowImap(true);
    // Nếu đã cấu hình thì thử lại kết nối ngầm để cập nhật trạng thái
    if (imapConfigured) runImapTest();
  };

  const handleDone = async (e) => {
    e.stopPropagation();
    if (claimBusy || claimedByOther) return;
    setClaimBusy(true);
    try {
      await accountsApi.claim(account._id);
      setClaimMsg(t('claim.claimedMsg') || 'Tài khoản bạn đã sở hữu, hãy vào Kho Acc để xem tiếp.');
      onAccountChanged && onAccountChanged();
    } catch (err) {
      setOtpErr(err.response?.data?.message || t('claim.claimFailed') || 'Không sở hữu được tài khoản');
    } finally { setClaimBusy(false); }
  };

  const handleRequestWholeAccount = (e) => {
    e.stopPropagation();
    if (onRequestAccess) onRequestAccess(REQUEST_ALL_KEY, t('permissions.all') || 'Xin quyền tổng', account);
  };

  return (
    <div
      className={`acc-row ${isOpen ? 'acc-row--open' : ''} acc-row--${status} ${lockedForMe ? 'acc-row--locked' : ''} ${claimedByMe ? 'acc-row--mine' : ''}`}
      style={{ animationDelay: `${Math.min(index, 20) * 25}ms` }}
    >
      <div className="acc-row__head" onClick={toggle} role="button" tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }}
        aria-expanded={isOpen}
      >
        <span className={`acc-row__chevron ${isOpen ? 'is-open' : ''}`}><FiChevronRight /></span>
        <span className={statusDot} title={statusLabel} />
        <span className="acc-row__icon"><FiShield /></span>

        <div className="acc-row__label">
          <span className="acc-row__name">{account.label}</span>
          <span className="acc-row__meta">
            <FiUser size={11} />
            {t('accounts.fieldsCount', { count: (account.data?.length || 0) })}
            {/* SECURITY: không lộ identifier/email ở header. Chi tiết chỉ hiện
                trong phần mở rộng (khi user đã có quyền tương ứng). */}
          </span>
        </div>

        {/* Chỉ báo đã có người sở hữu */}
        {claim.userId && (
          <Badge bg="" className={`acc-row__claim ${claimedByMe ? 'is-mine' : 'is-other'}`}
            title={claimedByMe ? t('claim.mine') || 'Bạn đang sở hữu tài khoản này' : t('claim.byOther') || 'Tài khoản đã có người sở hữu'}>
            {claimedByMe ? <><FiUserCheck/> {t('claim.yours') || 'Của bạn'}</> : <><FiLock/> {t('claim.owned') || 'Đã có chủ'}</>}
          </Badge>
        )}

        <Badge bg="" className={`acc-row__status acc-row__status--${status || 'active'}`}>{statusLabel}</Badge>

        <div className="acc-row__actions" onClick={(e) => e.stopPropagation()}>
          <button type="button" className="acc-row__icon-btn" title="Copy nhãn" onClick={copyLabel}><FiCopy /></button>
          {isAdmin && (
            <>
              <button type="button" className="acc-row__icon-btn acc-row__icon-btn--warn" title={t('common.edit')}
                onClick={(e) => { e.stopPropagation(); onEdit(account); }}><FiEdit /></button>
              <button type="button" className="acc-row__icon-btn acc-row__icon-btn--danger" title={t('common.delete')}
                onClick={(e) => { e.stopPropagation(); onDelete(account._id); }}><FiTrash /></button>
              {claim.userId && (
                <button type="button" className="acc-row__icon-btn" title="Giải phóng sở hữu"
                  onClick={async (e) => { e.stopPropagation(); try { await accountsApi.release(account._id); onAccountChanged && onAccountChanged(); } catch(_){} }}>
                  <FiUnlock/>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Action bar */}
      <div className="acc-actionbar" onClick={(e) => e.stopPropagation()}>
        {otpEnabled && (
          <button className={`acc-action ${otpLocked ? 'acc-action--locked' : ''}`} onClick={handleGetOtp}
            disabled={otpLoading || lockedForMe || otpLocked || otpCooldown > 0}
            title={
              lockedForMe ? t('claim.byOther') || 'Tài khoản đã có người sở hữu'
              : otpLocked ? (t('permissions.noOtpShort') || 'Bạn chưa được cấp quyền Get OTP')
              : otpCooldown > 0 ? (t('otp.wait', { n: otpCooldown }) || `Chờ ${otpCooldown}s để lấy OTP mới`)
              : (imapConfigured ? (t('otp.fetchLatest') || 'Lấy OTP mới nhất từ hộp thư') : (t('imap.notConfiguredShort') || 'Admin chưa cấu hình OTP/Mail'))
            }
          >
            {otpLoading
              ? <Spinner size="sm" animation="border"/>
              : (otpCooldown > 0 ? <span className="acc-action__count">{otpCooldown}s</span> : <FiKey/>)
            }
            {otpCooldown > 0 ? ' ' + (t('otp.waitLabel') || 'Chờ OTP') : ' ' + (t('otp.getBtn') || 'Get OTP')}
            {otpLocked && <span className="acc-action__lock" aria-hidden="true"><FiLock/></span>}
          </button>
        )}

        {mailEnabled && (
          <button className={`acc-action acc-action--mail ${mailLocked ? 'acc-action--locked' : ''}`} onClick={handleOpenMail}
            disabled={lockedForMe || mailLocked}
            title={
              lockedForMe ? t('claim.byOther') || 'Tài khoản đã có người sở hữu'
              : mailLocked ? (t('permissions.noMailShort') || 'Bạn chưa được cấp quyền Get Mail')
              : (imapConfigured ? (t('mail.openInbox') || 'Xem hộp thư') : (t('imap.notConfiguredShort') || 'Admin chưa cấu hình OTP/Mail'))
            }>
            <FiMail/> {t('mail.getBtn') || 'Get Mail'}
            {mailLocked && <span className="acc-action__lock" aria-hidden="true"><FiLock/></span>}
          </button>
        )}

        {twofaEnabled && (
          <button
            className={`acc-action acc-action--twofa ${twofaLocked ? 'acc-action--locked' : ''} ${twofa ? 'is-active' : ''}`}
            onClick={handleGetTwofa}
            disabled={twofaLoading || lockedForMe || twofaLocked}
            title={
              lockedForMe ? (t('claim.byOther') || 'Tài khoản đã có người sở hữu')
              : twofaLocked ? 'Bạn chưa được cấp quyền Get 2FA'
              : !twofaConfigured ? (isAdmin ? 'Bấm để cấu hình secret 2FA' : 'Admin chưa cấu hình 2FA')
              : (twofa ? 'Ẩn mã 2FA' : 'Hiện mã 2FA hiện tại (TOTP)')
            }
            style={{
              background: twofa ? 'linear-gradient(135deg,#8b5cf6,#6d28d9)' : undefined,
              color: twofa ? '#fff' : undefined,
              borderColor: twofa ? '#6d28d9' : undefined,
            }}
          >
            {twofaLoading ? <Spinner size="sm" animation="border"/> : <FiShield/>}
            {' '}Get 2FA
            {twofaLocked && <span className="acc-action__lock" aria-hidden="true"><FiLock/></span>}
          </button>
        )}

        {/* Xin quyền – nút chính = xin quyền tổng, mũi tên = xin theo từng nhóm còn thiếu */}
        {!isAdmin && !lockedForMe && (() => {
          const remaining = PERMISSION_CATEGORIES.filter(c => !approved.includes(c.key));
          const askAllPending = account.pendingRequestFields?.includes(REQUEST_ALL_KEY);
          // "Using lock": nếu account đang có user khác được cấp quyền còn hiệu
          // lực (backend trả `usingLocked`), khoá toàn bộ nút xin quyền cho tới
          // khi quyền của người kia hết hạn hoặc bị admin thu hồi.
          const usingLocked = !!account.usingLocked;
          const lockTitle = t('permissions.usingLocked')
            || 'Tài khoản đang được người dùng khác sử dụng — vui lòng đợi hết hạn hoặc admin thu hồi';
          return (
            <div className="acc-action-group d-inline-flex" role="group">
              <button
                type="button"
                className={`acc-action acc-action--askperm ${usingLocked ? 'acc-action--locked' : ''}`}
                onClick={handleRequestWholeAccount}
                disabled={askAllPending || usingLocked}
                title={usingLocked ? lockTitle : (askAllPending ? (t('permissions.pending') || 'Đang chờ admin duyệt') : (t('permissions.askAllTitle') || 'Gửi yêu cầu xin quyền tổng cho tài khoản này'))}
                style={{ borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
              >
                <FiShield/> {t('permissions.all') || 'Xin quyền tổng'}
                {usingLocked && <span className="acc-action__lock" aria-hidden="true"><FiLock/></span>}
              </button>
              <Dropdown>
                <Dropdown.Toggle
                  as="button"
                  type="button"
                  className={`acc-action acc-action--askperm acc-action--askperm-caret dropdown-no-caret ${usingLocked ? 'acc-action--locked' : ''}`}
                  disabled={remaining.length === 0 || usingLocked}
                  title={usingLocked ? lockTitle : (remaining.length === 0 ? (t('permissions.noneRemaining') || 'Bạn đã được cấp tất cả các nhóm quyền') : (t('permissions.askSpecific') || 'Xin thêm từng nhóm quyền còn thiếu'))}
                  style={{ borderTopLeftRadius: 0, borderBottomLeftRadius: 0, marginLeft: '-1px', padding: '0 8px' }}
                >
                  <FiChevronDown/>
                </Dropdown.Toggle>
                <Dropdown.Menu align="end">
                  <Dropdown.Header>{t('permissions.remainingHeader') || 'Quyền chưa được cấp'}</Dropdown.Header>
                  {remaining.map(cat => {
                    const pending = account.pendingRequestFields?.includes(cat.key);
                    return (
                      <Dropdown.Item
                        key={cat.key}
                        disabled={pending}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onRequestAccess) onRequestAccess(cat.key, t(`permissions.cat.${cat.key}`) || permissionLabel(cat.key), account);
                        }}
                      >
                        <FiShield className="me-2"/>
                        {t(`permissions.cat.${cat.key}`) || permissionLabel(cat.key)}
                        {pending && <span className="ms-2 badge bg-warning text-dark">{t('permissions.pending') || 'Đang chờ'}</span>}
                      </Dropdown.Item>
                    );
                  })}
                  {remaining.length === 0 && (
                    <Dropdown.ItemText className="text-muted small">
                      {t('permissions.noneRemaining') || 'Bạn đã được cấp tất cả các nhóm quyền'}
                    </Dropdown.ItemText>
                  )}
                </Dropdown.Menu>
              </Dropdown>
            </div>
          );
        })()}

        {/* Done — sau khi lấy OTP thành công, user bấm để "chốt sở hữu" */}
        {otp?.code && !claim.userId && !isAdmin && (
          <button className="acc-action acc-action--done" onClick={handleDone} disabled={claimBusy}
            title="Xác nhận sở hữu tài khoản này và chuyển vào Kho Acc">
            {claimBusy ? <Spinner size="sm" animation="border"/> : <FiCheckCircle/>} {t('claim.doneBtn') || 'Done'}
          </button>
        )}

        {/* IMAP button — admin */}
        {showImapButton && (() => {
          const st = !imapConfigured ? 'off'
            : imapState === 'testing' ? 'testing'
            : imapState === 'ok' ? 'ok'
            : imapState === 'fail' ? 'fail'
            : 'idle';
          const label = st === 'off' ? t('imap.stateOff') || 'IMAP · Chưa cấu hình'
            : st === 'testing' ? t('imap.stateTesting') || 'IMAP · Đang kiểm tra…'
            : st === 'ok' ? t('imap.stateOk') || 'IMAP · Đã kết nối'
            : st === 'fail' ? t('imap.stateFail') || 'IMAP · Mất kết nối'
            : t('imap.stateIdle') || 'IMAP · Kiểm tra';
          const Icon = st === 'ok' ? FiCheckCircle
            : st === 'fail' ? FiXCircle
            : st === 'testing' ? Spinner
            : FiSettings;
          return (
            <button
              className={`acc-action acc-imap acc-imap--${st}`}
              onClick={handleImapClick}
              disabled={!isAdmin}
              title={isAdmin ? (t('imap.adminEditHint') || 'Bấm để mở cấu hình IMAP (dù đã kết nối hay chưa)') : (t('imap.userReadOnly') || 'Chỉ Admin mới chỉnh sửa cấu hình IMAP')}
            >
              {st === 'testing' ? <Spinner size="sm" animation="border"/> : <Icon/>}
              <span>{label}</span>
            </button>
          );
        })()}

        {imapConfigured && imapState === 'fail' && imapErr && (
          <span className="acc-action-err"><FiXCircle/> {imapErr}</span>
        )}

        {/* Using pill — sáng khi có user được cấp quyền còn hiệu lực, tối mờ khi không có ai */}
        <UsingPill count={account.activeGrantCount || 0} />

        {/* Admin-only manual status switch (Tạm khóa nằm ở đây) */}
        {isAdmin && (
          <div className="acc-status-switch" role="group" aria-label="Trạng thái tài khoản">
            {STATUS_OPTIONS.map(opt => (
              <button
                key={opt}
                type="button"
                disabled={statusBusy}
                className={`acc-status-switch__btn acc-status-switch__btn--${opt} ${status === opt ? 'is-active' : ''}`}
                onClick={(e) => { e.stopPropagation(); handleChangeStatus(opt); }}
                title={t(`accounts.${opt}`)}
              >
                {t(`accounts.${opt}`)}
              </button>
            ))}
          </div>
        )}

        {!!otpErr && <span className="acc-action-err"><FiAlertCircle/> {otpErr}</span>}
        {!!claimMsg && <span className="acc-action-ok"><FiCheckCircle/> {claimMsg}</span>}
      </div>

      {(otp?.code || twofa?.code || (otpInfo && imapConfigured) || twofaErr) && (
        <div className="acc-otprow" onClick={(e) => e.stopPropagation()}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          {otp?.code && (
            <OtpChip otp={otp} ttl={otpTtl} onCopied={onCopySuccess}/>
          )}
          {twofa?.code && (
            <TwofaChip
              data={twofa}
              refreshing={twofaLoading}
              onRefresh={fetchTwofa}
              onClose={() => setTwofa(null)}
              onCopied={onCopySuccess}
            />
          )}
          {!otp?.code && otpInfo && imapConfigured && (
            <span className="acc-action-info"><FiAlertCircle/> {otpInfo}</span>
          )}
          {twofaErr && (
            <span className="acc-action-err"><FiAlertCircle/> {twofaErr}</span>
          )}
        </div>
      )}

      <Collapse in={isOpen}>
        <div>
          <div className="acc-row__body">
            <Row className="g-3">
              {/* Nguồn hiển thị = service.fields (đã lọc enabled). Khi admin
                  Sửa dịch vụ và bật thêm field mới -> field đó tự xuất hiện
                  trên MỌI account thẻ (giá trị trống). Khi tắt/xoá field
                  trong Sửa dịch vụ -> field biến mất khỏi mọi thẻ. */}
              {(service?.fields || [])
                .filter((sf) => sf.isEnabled && !['notes', 'email_otp', 'email_all'].includes(sf.fieldKey))
                .slice()
                .sort((a, b) => (a.order || 0) - (b.order || 0))
                .map((sf) => {
                  const field = (account.data || []).find(d => d.fieldKey === sf.fieldKey)
                    || { fieldKey: sf.fieldKey, value: '', isDecrypted: false };
                  return (
                    <Col xs={12} md={6} key={sf.fieldKey}>
                      <span className="acc-row__field-label">{fieldLabelFor(sf.fieldKey)}</span>
                      <FieldValue
                        accountId={account._id}
                        fieldKey={sf.fieldKey}
                        fieldLabel={fieldLabelFor(sf.fieldKey)}
                        fieldType={sf.fieldType || 'text'}
                        initialValue={field.value}
                        isDecrypted={isAdmin || !!field.isDecrypted}
                        isPending={isFieldPending(sf.fieldKey)}
                        onRequestAccess={onRequestAccess}
                        onCopySuccess={onCopySuccess}
                      />
                    </Col>
                  );
                })}
              {service?.fields?.find(f => f.fieldKey === 'notes')?.isEnabled && (
                <Col xs={12}>
                  <span className="acc-row__field-label d-flex align-items-center gap-1">
                    <FiFileText /> {t('accounts.notes')}
                  </span>
                  <FieldValue
                    accountId={account._id} fieldKey="notes" fieldLabel={t('accounts.notes')}
                    fieldType="textarea"
                    initialValue={account.notes || (isAdmin ? '' : '••••••••')}
                    isDecrypted={isAdmin || approved.includes('notes') || approved.includes('__account__')}
                    isPending={isFieldPending('notes')}
                    onRequestAccess={onRequestAccess}
                    onCopySuccess={onCopySuccess}
                  />
                </Col>
              )}
            </Row>
          </div>
        </div>
      </Collapse>

      {/* Lớp phủ khi bị khóa cho user khác */}
      {lockedForMe && (
        <div className="acc-row__lockmask" title={t('claim.byOther') || 'Tài khoản đã có người sở hữu'}>
          <FiLock/> {t('claim.byOther') || 'Tài khoản đã có người sở hữu'}
        </div>
      )}

      <ImapConfigModal key={`imap-${account._id}`} show={showImap} onHide={() => setShowImap(false)} account={account} service={service}
        onSaved={() => { testedRef.current = false; onAccountChanged && onAccountChanged(); }}/>
      <MailboxDrawer show={showMail} onHide={() => setShowMail(false)} account={account}/>
    </div>
  );
};

export default AccountCard;
