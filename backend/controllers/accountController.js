const Account = require('../models/Account');
const Service = require('../models/Service');
const AccessRequest = require('../models/AccessRequest');
const AuditLog = require('../models/AuditLog');
const { encrypt, decrypt, decryptOrThrow } = require('../utils/encryption');
const { maskValue, maskPassword } = require('../utils/maskUtils');
const imapService = require('../services/imapService');
const { broadcast, toAccount, toService } = require('../utils/realtime');
const { totp, isValidBase32Secret } = require('../utils/totp');

// Persist + broadcast IMAP live-status. Any user watching this account
// via socket (admin or not) will receive updates in realtime.
async function updateImapStatus(account, state, error) {
  try {
    if (!account || !account.imap) return;
    account.imap.lastStatus = state;
    account.imap.lastCheckedAt = new Date();
    account.imap.lastError = error ? String(error).slice(0, 500) : '';
    await account.save();
  } catch (_) { /* silent */ }
  try {
    toAccount(String(account._id), 'imap:status', {
      accountId: String(account._id),
      state,
      error: error ? String(error).slice(0, 500) : undefined,
      at: Date.now(),
    });
  } catch (_) { /* silent */ }
}


// ---------- helpers ----------

// Chỉ admin và user được admin cấp quyền `permissions.canUseProjects`
// mới được xem/thao tác với danh sách project.
const canUseProjects = (user) =>
  !!user && (user.role === 'admin' || !!user?.permissions?.canUseProjects);


const IDENTIFIER_KEYS = ['email', 'username', 'user', 'login', 'account', 'tài khoản', 'mail'];

function computeIdentifier(dataArr = [], serviceFields = []) {
  if (!Array.isArray(dataArr)) return '';
  // Priority: field named/typed as email, then username, then anything matching keywords.
  const byType = (type) => {
    const f = serviceFields.find(sf => sf.fieldType === type);
    if (!f) return null;
    const d = dataArr.find(x => x.fieldKey === f.fieldKey);
    return d ? d.value : null;
  };
  const cand = byType('email') || byType('phone') || (function () {
    for (const key of IDENTIFIER_KEYS) {
      const d = dataArr.find(x => x.fieldKey.toLowerCase() === key);
      if (d) return d.value;
    }
    return null;
  })();
  return (cand || '').toString().trim().toLowerCase();
}

// Mask identifier hiển thị cho user chưa có quyền: giữ 1-2 ký tự đầu + đuôi,
// còn lại thay bằng "•". Hỗ trợ định dạng email: mask riêng local-part, giữ
// domain để user vẫn biết đây là account thuộc dịch vụ nào (gmail/outlook...).
function maskIdentifier(v) {
  const s = String(v || '').trim();
  if (!s) return s;
  const maskPart = (p) => {
    if (!p) return p;
    if (p.length <= 2) return p[0] + '•';
    if (p.length <= 4) return p[0] + '•••' + p[p.length - 1];
    return p.slice(0, 2) + '••••' + p.slice(-1);
  };
  const at = s.indexOf('@');
  if (at > 0) {
    const local = s.slice(0, at);
    const domain = s.slice(at + 1);
    // Bỏ suffix "+xxx" (Gmail plus trick) trước khi mask để không lộ tag.
    const plus = local.indexOf('+');
    const base = plus > -1 ? local.slice(0, plus) : local;
    return `${maskPart(base)}@${domain}`;
  }
  return maskPart(s);
}

const getMaskedAccountData = async (account, user) => {
  const service = await Service.findById(account.serviceId);
  const accountObj = account.toObject();

  // Tính các nhóm quyền đã được duyệt (còn hiệu lực) cho user này trên account này.
  let grantedSet = new Set();
  if (user.role !== 'admin') {
    const grantedReqs = await AccessRequest.find({
      requesterId: user._id,
      accountId: account._id,
      status: 'approved',
      expiresAt: { $gt: new Date() },
    });
    grantedReqs.forEach((r) => {
      const fs = (r.grantedFields && r.grantedFields.length) ? r.grantedFields : [r.fieldKey];
      fs.forEach((f) => grantedSet.add(f));
    });
  }
  const hasAccountGrant = grantedSet.has('__account__');
  const projectsAllowed = canUseProjects(user) || hasAccountGrant;

  // Projects là PRIVATE theo từng user và chỉ hiển thị cho user
  // có quyền (`admin`, `permissions.canUseProjects` hoặc được cấp quyền tài khoản).
  // Người khác không thấy project của người khác.
  if (!projectsAllowed) {
    accountObj.projects = [];
    accountObj.canUseProjects = false;
  } else {
    accountObj.projects = (accountObj.projects || []).filter(
      (p) => p.userId && String(p.userId) === String(user._id)
    );
    accountObj.canUseProjects = true;
  }

  // Số user hiện đang được cấp quyền còn hiệu lực trên account này.
  // Dùng cho pill "Using" live-animation trên AccountCard: >0 = sáng lên,
  // =0 = tối mờ. Đếm theo requesterId để tránh nhân đôi khi 1 user có
  // nhiều approved request cho các nhóm quyền khác nhau.
  let activeGrantCount = 0;
  let activeGrantByMe = false;
  try {
    const granters = await AccessRequest.distinct('requesterId', {
      accountId: account._id,
      status: 'approved',
      expiresAt: { $gt: new Date() },
    });
    activeGrantCount = Array.isArray(granters) ? granters.length : 0;
    activeGrantByMe = Array.isArray(granters)
      && granters.some((g) => String(g) === String(user._id));
  } catch (_) { activeGrantCount = 0; activeGrantByMe = false; }
  accountObj.activeGrantCount = activeGrantCount;
  accountObj.activeGrantByMe = activeGrantByMe;
  // "Using lock": khi có ít nhất 1 người dùng đang được cấp quyền còn hiệu lực
  // trên tài khoản này, những user KHÁC (không phải chính họ, không phải admin)
  // sẽ không được phép gửi yêu cầu xin quyền. Khi tất cả grant hết hạn/thu hồi,
  // khoá tự mở lại. Không ảnh hưởng đến các tài khoản khác.
  accountObj.usingLocked = activeGrantCount > 0 && !activeGrantByMe && user.role !== 'admin';

  // Never leak IMAP password
  if (accountObj.imap) {
    accountObj.imap = {
      host: accountObj.imap.host || '',
      port: accountObj.imap.port || 993,
      secure: accountObj.imap.secure !== false,
      user: accountObj.imap.user || '',
      otpAllowedSenders: accountObj.imap.otpAllowedSenders || [],
      otpConditionalEmails: accountObj.imap.otpConditionalEmails || [],
      configured: !!accountObj.imap.configured,
      lastStatus: accountObj.imap.lastStatus || 'idle',
      lastCheckedAt: accountObj.imap.lastCheckedAt || null,
      lastError: accountObj.imap.lastError || '',
    };
  }
  // 2FA metadata — không bao giờ trả secret ra client.
  if (accountObj.twofa) {
    accountObj.twofa = {
      configured: !!accountObj.twofa.configured,
      label: accountObj.twofa.label || '',
    };
  } else {
    accountObj.twofa = { configured: false, label: '' };
  }

  // Chỉ admin toàn cục mới tự động xem được toàn bộ dữ liệu đã giải mã.
  // Service public KHÔNG còn tự cấp full data — user phải request quyền.
  if (user.role === 'admin') {
    accountObj.data = accountObj.data.map(field => {
      try { return { ...field, value: decrypt(field.value), isDecrypted: true }; }
      catch (_) { return field; }
    });
    if (accountObj.notes) accountObj.notes = decrypt(accountObj.notes);
    accountObj.approvedFields = accountObj.data.map(f => f.fieldKey);
    return accountObj;
  }

  // Ẩn (mask) identifier hiển thị ở header card khi user chưa được cấp bất kỳ
  // quyền nào và không phải chủ sở hữu — tránh lộ email/username trong danh sách.
  const claimOwner = accountObj.claim && accountObj.claim.userId
    && String(accountObj.claim.userId) === String(user._id);
  if (!claimOwner && grantedSet.size === 0 && accountObj.identifier) {
    accountObj.identifier = maskIdentifier(accountObj.identifier);
  }

  const approvedFields = Array.from(grantedSet);
  const hasAccountCat = grantedSet.has('__account__');
  const hasPasswordCat = grantedSet.has('__password__');

  accountObj.data = accountObj.data.map(field => {
    const serviceField = service?.fields.find(f => f.fieldKey === field.fieldKey);
    const isPassword = serviceField?.fieldType === 'password';
    // Trường mật khẩu mở khi có nhóm '__password__'; trường khác mở khi có nhóm
    // '__account__'. Ngoài ra vẫn hỗ trợ cấp quyền theo từng trường cụ thể.
    const isApproved = grantedSet.has(field.fieldKey)
      || (isPassword ? hasPasswordCat : hasAccountCat);
    const decryptedVal = decrypt(field.value);
    return {
      ...field,
      value: isApproved ? decryptedVal : (isPassword ? maskPassword() : maskValue(decryptedVal)),
      isDecrypted: isApproved,
      isPendingRequest: false,
    };
  });

  const isNotesApproved = grantedSet.has('notes') || hasAccountCat;
  accountObj.notes = isNotesApproved ? decrypt(accountObj.notes) : (accountObj.notes ? '••••••••' : '');
  accountObj.approvedFields = approvedFields;
  return accountObj;
};

function sendDuplicateError(res) {
  return res.status(409).json({
    success: false,
    code: 'DUPLICATE_IDENTIFIER',
    message: 'Tài khoản này đã tồn tại trong dịch vụ. Vui lòng dùng email/username khác.',
  });
}

// ---------- existing endpoints ----------

// Chặn user thường truy cập tài nguyên thuộc service đã khóa (isLocked=true).
// Admin luôn được phép. Trả 403 để chống bypass URL trực tiếp.
async function ensureServiceAccessible(user, serviceId, res) {
  if (!serviceId) return true;
  if (user && user.role === 'admin') return true;
  try {
    const svc = await Service.findById(serviceId).select('isLocked');
    if (svc && svc.isLocked) {
      // Moderator được cấp scope tương ứng vẫn xem all (bỏ qua isLocked).
      if (user && user.role === 'moderator' && Array.isArray(user.moderatorScopes)) {
        const allowed = user.moderatorScopes.some((s) => String(s) === String(serviceId));
        if (allowed) return true;
      }
      res.status(403).json({ success: false, code: 'SERVICE_LOCKED', message: 'Danh mục dịch vụ này đang bị khóa' });
      return false;
    }
  } catch (_) { /* để endpoint xử lý tiếp */ }
  return true;
}

exports.getAccountsByService = async (req, res, next) => {
  try {
    const { serviceId } = req.params;
    if (!(await ensureServiceAccessible(req.user, serviceId, res))) return;
    const accounts = await Account.find({ serviceId }).sort({ createdAt: -1 });
    const masked = await Promise.all(accounts.map(async (acc) => {
      const m = await getMaskedAccountData(acc, req.user);
      const pending = await AccessRequest.find({ requesterId: req.user._id, accountId: acc._id, status: 'pending' });
      m.pendingRequestFields = pending.map(r => r.fieldKey);
      return m;
    }));
    res.json({ success: true, accounts: masked });
  } catch (e) { next(e); }
};

exports.getAccountById = async (req, res, next) => {
  try {
    const account = await Account.findById(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    if (!(await ensureServiceAccessible(req.user, account.serviceId, res))) return;
    res.json({ success: true, account: await getMaskedAccountData(account, req.user) });
  } catch (e) { next(e); }
};

exports.createAccount = async (req, res, next) => {
  try {
    const { serviceId, label, data, notes } = req.body;
    const service = await Service.findById(serviceId);
    if (!service) return res.status(404).json({ success: false, message: 'Không tìm thấy dịch vụ' });

    const identifier = computeIdentifier(data, service.fields);

    // Explicit duplicate check (nice message) before insert
    if (identifier) {
      const dup = await Account.findOne({ serviceId, identifier });
      if (dup) return sendDuplicateError(res);
    }

    const encryptedData = (data || []).map(f => ({ fieldKey: f.fieldKey, value: encrypt(f.value) }));
    const account = await Account.create({
      serviceId, label, identifier,
      data: encryptedData,
      notes: notes ? encrypt(notes) : '',
      createdBy: req.user._id,
    });

    await AuditLog.create({
      userId: req.user._id, action: 'CREATE_ACCOUNT', targetType: 'account', targetId: account._id,
      details: `Thêm tài khoản "${label}" cho dịch vụ ID: ${serviceId}`, ipAddress: req.ip,
    });

    (() => { const _p = { serviceId: String(serviceId), accountId: String(account._id), action: 'create' }; if (_p && _p.serviceId) toService(String(_p.serviceId), 'accounts:changed', _p); if (_p && _p.accountId) toAccount(String(_p.accountId), 'accounts:changed', _p); })()
    broadcast('dashboard:changed', {});
    res.status(201).json({ success: true, message: 'Thêm tài khoản mới thành công', account });
  } catch (error) {
    if (error && error.code === 11000) return sendDuplicateError(res);
    next(error);
  }
};

exports.updateAccount = async (req, res, next) => {
  try {
    const { label, data, notes, status } = req.body;
    const account = await Account.findById(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });

    const service = await Service.findById(account.serviceId);
    if (label) account.label = label;
    if (status) account.status = status;

    if (data) {
      account.data = data.map(field => {
        const isNew = field.value !== '••••••••' && !field.value.includes(':');
        return { fieldKey: field.fieldKey, value: isNew ? encrypt(field.value) : field.value };
      });
      // recompute identifier from raw (decrypted) values in payload
      const identifier = computeIdentifier(data, service ? service.fields : []);
      if (identifier && identifier !== account.identifier) {
        const dup = await Account.findOne({ serviceId: account.serviceId, identifier, _id: { $ne: account._id } });
        if (dup) return sendDuplicateError(res);
        account.identifier = identifier;
      }
    }

    if (notes !== undefined) {
      const isNewNotes = notes !== '••••••••' && !notes.includes(':');
      account.notes = isNewNotes ? encrypt(notes) : account.notes;
    }

    await account.save();
    await AuditLog.create({
      userId: req.user._id, action: 'UPDATE_ACCOUNT', targetType: 'account', targetId: account._id,
      details: `Cập nhật tài khoản: "${account.label}"`, ipAddress: req.ip,
    });
    (() => { const _p = { serviceId: String(account.serviceId), accountId: String(account._id), action: 'update' }; if (_p && _p.serviceId) toService(String(_p.serviceId), 'accounts:changed', _p); if (_p && _p.accountId) toAccount(String(_p.accountId), 'accounts:changed', _p); })()
    res.json({ success: true, message: 'Cập nhật tài khoản thành công', account });
  } catch (error) {
    if (error && error.code === 11000) return sendDuplicateError(res);
    next(error);
  }
};

exports.deleteAccount = async (req, res, next) => {
  try {
    const account = await Account.findById(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    await Account.findByIdAndDelete(req.params.id);
    await AccessRequest.deleteMany({ accountId: account._id });
    await AuditLog.create({
      userId: req.user._id, action: 'DELETE_ACCOUNT', targetType: 'account', targetId: account._id,
      details: `Xóa tài khoản: "${account.label}"`, ipAddress: req.ip,
    });
    (() => { const _p = { serviceId: String(account.serviceId), accountId: String(account._id), action: 'delete' }; if (_p && _p.serviceId) toService(String(_p.serviceId), 'accounts:changed', _p); if (_p && _p.accountId) toAccount(String(_p.accountId), 'accounts:changed', _p); })()
    broadcast('dashboard:changed', {});
    res.json({ success: true, message: 'Xóa tài khoản thành công' });
  } catch (e) { next(e); }
};

exports.getDecryptedField = async (req, res, next) => {
  try {
    const { id, fieldKey } = req.params;
    const account = await Account.findById(id);
    if (!account) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });

    let isApproved = req.user.role === 'admin';
    // Bỏ auto-approve khi service public — public chỉ cho phép user gửi yêu cầu
    // quyền, không mở dữ liệu đã giải mã tự động.
    if (!isApproved) {
      const request = await AccessRequest.findOne({
        requesterId: req.user._id, accountId: id, fieldKey,
        status: 'approved', expiresAt: { $gt: new Date() },
      });
      if (request) isApproved = true;
    }
    if (!isApproved) return res.status(403).json({ success: false, message: 'Bạn chưa được cấp quyền xem thông tin này' });

    let decryptedValue = '';
    if (fieldKey === 'notes') decryptedValue = decrypt(account.notes);
    else {
      const field = account.data.find(f => f.fieldKey === fieldKey);
      if (!field) return res.status(404).json({ success: false, message: 'Không tìm thấy trường dữ liệu yêu cầu' });
      decryptedValue = decrypt(field.value);
    }

    await AuditLog.create({
      userId: req.user._id, action: 'VIEW_CREDENTIALS', targetType: 'account', targetId: account._id,
      details: `Xem thông tin giải mã trường "${fieldKey}" của tài khoản "${account.label}"`, ipAddress: req.ip,
    });
    res.json({ success: true, value: decryptedValue });
  } catch (e) { next(e); }
};

// ---------- new: duplicate check ----------

exports.checkDuplicate = async (req, res, next) => {
  try {
    const { serviceId, identifier, excludeId } = req.query;
    if (!serviceId || !identifier) return res.json({ success: true, duplicate: false });
    const q = { serviceId, identifier: String(identifier).trim().toLowerCase() };
    if (excludeId) q._id = { $ne: excludeId };
    const exists = await Account.exists(q);
    res.json({ success: true, duplicate: !!exists });
  } catch (e) { next(e); }
};

// ---------- new: IMAP config & test ----------

exports.saveImap = async (req, res, next) => {
  try {
    const { host, port, secure, user, password, otpAllowedSenders, otpConditionalEmails } = req.body || {};
    const account = await Account.findById(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    if (!(await ensureServiceAccessible(req.user, account.serviceId, res))) return;

    const parseList = (value) => {
      const list = Array.isArray(value) ? value : String(value || '').split(/\r?\n|,/);
      return [...new Set(list.map(v => String(v || '').trim().toLowerCase()).filter(Boolean))];
    };

    account.imap = {
      host: String(host || '').trim(),
      port: Number(port) || 993,
      secure: secure !== false,
      user: String(user || '').trim(),
      passwordEnc: password ? encrypt(password) : (account.imap ? account.imap.passwordEnc : ''),
      otpAllowedSenders: parseList(otpAllowedSenders),
      otpConditionalEmails: parseList(otpConditionalEmails),
      configured: !!(host && user && (password || (account.imap && account.imap.passwordEnc))),
    };
    await account.save();
    await AuditLog.create({
      userId: req.user._id, action: 'UPDATE_IMAP', targetType: 'account', targetId: account._id,
      details: `Cập nhật cấu hình IMAP cho "${account.label}"`, ipAddress: req.ip,
    });
    (() => { const _p = { serviceId: String(account.serviceId), accountId: String(account._id), action: 'imap' }; if (_p && _p.serviceId) toService(String(_p.serviceId), 'accounts:changed', _p); if (_p && _p.accountId) toAccount(String(_p.accountId), 'accounts:changed', _p); })()

    // QUAN TRỌNG: KHÔNG mark 'ok' bừa. Phải THỰC SỰ kết nối bằng chính creds
    // vừa lưu để biết có đúng App Password không. Trạng thái của từng account
    // hoàn toàn độc lập — chỉ account này bị cập nhật, các account khác không
    // bao giờ bị nhảy trạng thái do thao tác lưu này.
    let verifyOk = false;
    let verifyErr = '';
    try {
      const password = decryptOrThrow(account.imap.passwordEnc, 'Mật khẩu IMAP');
      await imapService.testConnection({
        host: account.imap.host,
        port: account.imap.port,
        secure: account.imap.secure,
        user: account.imap.user,
        password,
      });
      verifyOk = true;
    } catch (verifyE) {
      verifyErr = verifyE.message || 'Kết nối thất bại';
    }
    await updateImapStatus(account, verifyOk ? 'ok' : 'fail', verifyOk ? '' : verifyErr);

    res.json({
      success: true,
      message: verifyOk ? 'Đã lưu cấu hình IMAP và kết nối thành công' : 'Đã lưu cấu hình IMAP nhưng KHÔNG kết nối được: ' + verifyErr,
      verified: verifyOk,
      imap: { ...account.imap.toObject?.() || account.imap, passwordEnc: undefined },
    });
  } catch (e) { next(e); }
};

exports.testImap = async (req, res, next) => {
  try {
    const { host, port, secure, user, password, useSaved } = req.body || {};
    let creds = { host, port, secure, user, password };
    if (useSaved || !password) {
      const account = await Account.findById(req.params.id);
      if (!account || !account.imap || !account.imap.configured) {
        return res.status(400).json({ success: false, message: 'Tài khoản chưa cấu hình IMAP' });
      }
      creds = {
        host: host || account.imap.host,
        port: port || account.imap.port,
        secure: secure !== undefined ? secure : account.imap.secure,
        user: user || account.imap.user,
          password: decryptOrThrow(account.imap.passwordEnc, 'Mật khẩu IMAP'),
      };
    }
    if (!creds.host || !creds.user || !creds.password) {
      return res.status(400).json({ success: false, message: 'Thiếu host / user / password' });
    }
    await imapService.testConnection(creds);
    try {
      const acc = await Account.findById(req.params.id);
      if (acc) await updateImapStatus(acc, 'ok');
    } catch (_) {}
    res.json({ success: true, message: 'Kết nối IMAP thành công' });
  } catch (e) {
    try {
      const acc = await Account.findById(req.params.id);
      if (acc) await updateImapStatus(acc, 'fail', e.message);
    } catch (_) {}
    const code = e.code === 'DECRYPT_FAILED' ? 'IMAP_DECRYPT_FAILED' : 'IMAP_TEST_FAILED';
    res.status(400).json({ success: false, code, message: `Kết nối thất bại: ${e.message || 'Lỗi không xác định'}` });
  }
};

// ---------- new: OTP & Mails ----------

async function getImapCreds(account) {
  if (!account.imap || !account.imap.configured) throw new Error('IMAP_NOT_CONFIGURED');
  const password = decryptOrThrow(account.imap.passwordEnc, 'Mật khẩu IMAP');
  if (!password) throw new Error('IMAP_PASSWORD_REQUIRED');
  return {
    host: account.imap.host,
    port: account.imap.port,
    secure: account.imap.secure,
    user: account.imap.user,
    password,
  };
}

exports.getOtp = async (req, res, next) => {
  try {
    const account = await Account.findById(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    if (!(await ensureServiceAccessible(req.user, account.serviceId, res))) return;

    if (account.claim && account.claim.userId
        && String(account.claim.userId) !== String(req.user._id)
        && req.user.role !== 'admin') {
      return res.status(423).json({ success: false, code: 'ALREADY_CLAIMED', message: 'Tài khoản này đã có người sở hữu' });
    }

    // OTP validity window (minutes) is configured per-service
    const service = await Service.findById(account.serviceId).select('settings');
    const ttlMinutes = (service && service.settings && service.settings.otpTtlMinutes) || 10;
    const maxScan = (service && service.settings && service.settings.otpMaxScan) || 15;
    const otpTtl = ttlMinutes * 60; // seconds

    // Short fetch cache (30s) so repeated clicks don't hammer IMAP.
    if (account.otpCache && account.otpCache.fetchedAt &&
        (Date.now() - new Date(account.otpCache.fetchedAt).getTime() < 30_000)) {
      return res.json({ success: true, cached: true, otp: account.otpCache, otpTtl });
    }

    const creds = await getImapCreds(account);
    // Toggle-level control: nếu service tắt toggle tương ứng -> bỏ qua bộ lọc
    // (coi như "cho phép tất cả"). Mặc định otpAllowedSendersEnabled = true
    // để tương thích cấu hình cũ; otpConditionalEmailEnabled = false.
    const svcSettings = (service && service.settings) || {};
    const sendersEnabled = svcSettings.otpAllowedSendersEnabled !== false;
    // Áp dụng bộ lọc "Email điều kiện" nếu account có nhập danh sách,
    // KHÔNG phụ thuộc toggle service — tránh việc quên bật toggle dẫn tới
    // OTP bị chia sẻ chéo giữa các account dùng cùng inbox (a+001, a+002...).
    const condList = account.imap?.otpConditionalEmails || [];
    const conditionalEnabled = condList.length > 0 || svcSettings.otpConditionalEmailEnabled === true;
    const result = await imapService.fetchLatestOtp(creds, {
      maxScan,
      allowedSenders: sendersEnabled ? (account.imap?.otpAllowedSenders || []) : [],
      conditionalRecipients: conditionalEnabled ? condList : [],
    });
    if (!result) {
      // IMAP kết nối OK nhưng không có mã OTP hợp lệ trong hộp thư — coi như thành công, không flip inactive
      await updateImapStatus(account, 'ok');
      toAccount(String(account._id), 'otp:new', { accountId: String(account._id), otp: null, otpTtl, notFound: true });
      return res.json({ success: true, otp: null, notFound: true, otpTtl, message: 'Không có mã OTP hợp lệ' });
    }

    account.otpCache = { ...result, fetchedAt: new Date() };
    await account.save();

    await AuditLog.create({
      userId: req.user._id, action: 'GET_OTP', targetType: 'account', targetId: account._id,
      details: `Lấy OTP cho "${account.label}"`, ipAddress: req.ip,
    });
    toAccount(String(account._id), 'otp:new', { accountId: String(account._id), otp: account.otpCache, otpTtl });
    await updateImapStatus(account, 'ok');
    res.json({ success: true, otp: account.otpCache, otpTtl });
  } catch (e) {
    if (e.message === 'IMAP_NOT_CONFIGURED') {
      return res.status(400).json({ success: false, code: 'IMAP_NOT_CONFIGURED', message: 'Tài khoản chưa cấu hình IMAP' });
    }
    try {
      const acc = await Account.findById(req.params.id);
      if (acc) await updateImapStatus(acc, 'fail', e.message);
    } catch (_) {}
    if (e.code === 'DECRYPT_FAILED' || e.message === 'IMAP_PASSWORD_REQUIRED') {
      return res.status(400).json({ success: false, code: 'IMAP_DECRYPT_FAILED', message: 'Mật khẩu IMAP đã lưu không còn giải mã được. Vui lòng mở cấu hình IMAP và nhập lại mật khẩu/app password.' });
    }
    res.status(500).json({ success: false, message: `Lỗi IMAP: ${e.message}` });
  }
};

exports.listMails = async (req, res, next) => {
  try {
    const account = await Account.findById(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    if (!(await ensureServiceAccessible(req.user, account.serviceId, res))) return;
    if (account.claim && account.claim.userId
        && String(account.claim.userId) !== String(req.user._id)
        && req.user.role !== 'admin') {
      return res.status(423).json({ success: false, code: 'ALREADY_CLAIMED', message: 'Tài khoản này đã có người sở hữu' });
    }
    const creds = await getImapCreds(account);
    const limit = Math.min(Number(req.query.limit) || 25, 100);

    const parseSenders = (val) => {
      if (!val) return [];
      const arr = Array.isArray(val) ? val : String(val).split(/\r?\n|,/);
      return [...new Set(arr.map(v => String(v || '').trim().toLowerCase()).filter(Boolean))];
    };

    const isAdmin = req.user && req.user.role === 'admin';
    const opts = { limit };

    if (isAdmin) {
      // Admin: optional whitelist filter passed from UI
      const senders = parseSenders(req.query.senders);
      if (senders.length) opts.senders = senders;
      if (req.query.since) opts.sinceDate = new Date(req.query.since);
    } else {
      // Non-admin: hard-limit to today only; the mailbox result is per-request
      // (only the requesting user sees their own fetch) — bảo mật giữa các user.
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      opts.sinceDate = start;
    }

    const mails = await imapService.listRecentMails(creds, opts);
    await updateImapStatus(account, 'ok');
    res.json({ success: true, mails, scope: isAdmin ? 'admin' : 'self-today' });
  } catch (e) {
    if (e.message === 'IMAP_NOT_CONFIGURED') {
      return res.status(400).json({ success: false, code: 'IMAP_NOT_CONFIGURED', message: 'Tài khoản chưa cấu hình IMAP' });
    }
    try {
      const acc = await Account.findById(req.params.id);
      if (acc) await updateImapStatus(acc, 'fail', e.message);
    } catch (_) {}
    if (e.code === 'DECRYPT_FAILED' || e.message === 'IMAP_PASSWORD_REQUIRED') {
      return res.status(400).json({ success: false, code: 'IMAP_DECRYPT_FAILED', message: 'Mật khẩu IMAP đã lưu không còn giải mã được. Vui lòng mở cấu hình IMAP và nhập lại mật khẩu/app password.' });
    }
    res.status(500).json({ success: false, message: `Lỗi IMAP: ${e.message}` });
  }
};

exports.getMail = async (req, res, next) => {
  try {
    const account = await Account.findById(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    if (!(await ensureServiceAccessible(req.user, account.serviceId, res))) return;
    const creds = await getImapCreds(account);
    const uid = Number(req.params.uid);
    const mail = await imapService.getMailByUid(creds, uid);
    if (!mail) return res.status(404).json({ success: false, message: 'Không tìm thấy mail' });
    await AuditLog.create({
      userId: req.user._id, action: 'READ_MAIL', targetType: 'account', targetId: account._id,
      details: `Đọc mail uid=${uid} của "${account.label}"`, ipAddress: req.ip,
    });
    res.json({ success: true, mail });
  } catch (e) {
    if (e.message === 'IMAP_NOT_CONFIGURED') {
      return res.status(400).json({ success: false, code: 'IMAP_NOT_CONFIGURED', message: 'Tài khoản chưa cấu hình IMAP' });
    }
    if (e.code === 'DECRYPT_FAILED' || e.message === 'IMAP_PASSWORD_REQUIRED') {
      return res.status(400).json({ success: false, code: 'IMAP_DECRYPT_FAILED', message: 'Mật khẩu IMAP đã lưu không còn giải mã được. Vui lòng mở cấu hình IMAP và nhập lại mật khẩu/app password.' });
    }
    res.status(500).json({ success: false, message: `Lỗi IMAP: ${e.message}` });
  }
};

// ---------- claim ownership (Kho Acc) ----------

// Trong getMaskedAccountData, gắn claim info để FE biết account đã có chủ.
// Ta patch trực tiếp vào lời gọi: expose account.claim ở getAccountsByService/getAccountById.
// Vì getMaskedAccountData đã trả accountObj (đã .toObject()) nên claim đã tự nằm trong đó.

exports.claimAccount = async (req, res, next) => {
  try {
    const account = await Account.findById(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    if (!(await ensureServiceAccessible(req.user, account.serviceId, res))) return;
    if (account.claim && account.claim.userId && String(account.claim.userId) !== String(req.user._id) && req.user.role !== 'admin') {
      return res.status(409).json({ success: false, code: 'ALREADY_CLAIMED', message: 'Tài khoản này đã có người sở hữu' });
    }
    account.claim = { userId: req.user._id, claimedAt: new Date() };
    await account.save();
    await AuditLog.create({
      userId: req.user._id, action: 'CLAIM_ACCOUNT', targetType: 'account', targetId: account._id,
      details: `Sở hữu tài khoản "${account.label}"`, ipAddress: req.ip,
    });
    toAccount(String(account._id), 'claim:changed', { accountId: String(account._id), claim: { userId: String(req.user._id), displayName: req.user.fullName || req.user.username || req.user.email } });
    (() => { const _p = { serviceId: String(account.serviceId), accountId: String(account._id), action: 'claim' }; if (_p && _p.serviceId) toService(String(_p.serviceId), 'accounts:changed', _p); if (_p && _p.accountId) toAccount(String(_p.accountId), 'accounts:changed', _p); })()
    res.json({ success: true, message: 'Đã ghi nhận sở hữu. Mở "Kho Acc" để dùng tiếp.', claim: account.claim });
  } catch (e) { next(e); }
};

exports.releaseAccount = async (req, res, next) => {
  try {
    const account = await Account.findById(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    if (!(await ensureServiceAccessible(req.user, account.serviceId, res))) return;
    const isOwner = account.claim && account.claim.userId && String(account.claim.userId) === String(req.user._id);
    if (!isOwner && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Bạn không phải chủ sở hữu' });
    }
    account.claim = { userId: null, claimedAt: null };
    await account.save();
    await AuditLog.create({
      userId: req.user._id, action: 'RELEASE_ACCOUNT', targetType: 'account', targetId: account._id,
      details: `Giải phóng tài khoản "${account.label}"`, ipAddress: req.ip,
    });
    toAccount(String(account._id), 'claim:changed', { accountId: String(account._id), claim: null });
    (() => { const _p = { serviceId: String(account.serviceId), accountId: String(account._id), action: 'release' }; if (_p && _p.serviceId) toService(String(_p.serviceId), 'accounts:changed', _p); if (_p && _p.accountId) toAccount(String(_p.accountId), 'accounts:changed', _p); })()
    res.json({ success: true, message: 'Đã giải phóng tài khoản' });
  } catch (e) { next(e); }
};

exports.listMyClaims = async (req, res, next) => {
  try {
    const accounts = await Account.find({ 'claim.userId': req.user._id })
      .populate('serviceId', 'name color icon')
      .sort({ 'claim.claimedAt': -1 });
    const masked = await Promise.all(accounts.map(async (acc) => {
      // Owner được xem như đã có quyền toàn bộ field cho lần lấy này
      const obj = await getMaskedAccountData(acc, req.user);
      return obj;
    }));
    res.json({ success: true, accounts: masked });
  } catch (e) { next(e); }
};

// ---------- projects (per-user private, chỉ user có quyền mới dùng) ----------

// Trả về danh sách project chỉ của current user, để FE luôn thấy đúng
// (private, không lộ project của người khác).
const scopedProjects = (account, user) =>
  (account.projects || []).filter(
    (p) => p.userId && String(p.userId) === String(user._id)
  );

const hasAccountGrantFor = async (userId, accountId) => {
  const req = await AccessRequest.findOne({
    requesterId: userId,
    accountId,
    status: 'approved',
    grantedFields: '__account__',
    expiresAt: { $gt: new Date() },
  });
  return !!req;
};

const ensureProjectsPermission = async (req, res) => {
  if (canUseProjects(req.user)) return true;
  // User được cấp quyền tài khoản ('__account__') cũng được dùng Projects.
  if (await hasAccountGrantFor(req.user._id, req.params.id)) return true;
  res.status(403).json({ success: false, message: 'Bạn không có quyền dùng Projects' });
  return false;
};

exports.addProject = async (req, res, next) => {
  try {
    if (!(await ensureProjectsPermission(req, res))) return;
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ success: false, message: 'Tên project không được trống' });
    if (name.length > 120) return res.status(400).json({ success: false, message: 'Tên project quá dài' });
    const account = await Account.findById(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    if (!(await ensureServiceAccessible(req.user, account.serviceId, res))) return;
    // Chống trùng chỉ trong phạm vi của current user
    const mine = scopedProjects(account, req.user);
    const dup = mine.some(p => p.name.toLowerCase() === name.toLowerCase());
    if (dup) return res.status(409).json({ success: false, message: 'Project này đã có trong danh sách' });
    account.projects.push({ name, userId: req.user._id, createdBy: req.user._id });
    await account.save();
    (() => { const _p = { serviceId: String(account.serviceId), accountId: String(account._id), action: 'project-add' }; if (_p && _p.serviceId) toService(String(_p.serviceId), 'accounts:changed', _p); if (_p && _p.accountId) toAccount(String(_p.accountId), 'accounts:changed', _p); })()
    res.json({ success: true, projects: scopedProjects(account, req.user) });
  } catch (e) { next(e); }
};

exports.updateProject = async (req, res, next) => {
  try {
    if (!(await ensureProjectsPermission(req, res))) return;
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ success: false, message: 'Tên project không được trống' });
    if (name.length > 120) return res.status(400).json({ success: false, message: 'Tên project quá dài' });
    const account = await Account.findById(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    if (!(await ensureServiceAccessible(req.user, account.serviceId, res))) return;
    const proj = account.projects.id(req.params.projectId);
    if (!proj) return res.status(404).json({ success: false, message: 'Không tìm thấy project' });
    // Chỉ chủ sở hữu mới sửa được project của mình
    if (!proj.userId || String(proj.userId) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền sửa project này' });
    }
    const mine = scopedProjects(account, req.user);
    const dup = mine.some(p => String(p._id) !== String(proj._id) && p.name.toLowerCase() === name.toLowerCase());
    if (dup) return res.status(409).json({ success: false, message: 'Tên project bị trùng' });
    proj.name = name;
    proj.updatedAt = new Date();
    await account.save();
    (() => { const _p = { serviceId: String(account.serviceId), accountId: String(account._id), action: 'project-update' }; if (_p && _p.serviceId) toService(String(_p.serviceId), 'accounts:changed', _p); if (_p && _p.accountId) toAccount(String(_p.accountId), 'accounts:changed', _p); })()
    res.json({ success: true, projects: scopedProjects(account, req.user) });
  } catch (e) { next(e); }
};

exports.deleteProject = async (req, res, next) => {
  try {
    if (!(await ensureProjectsPermission(req, res))) return;
    const account = await Account.findById(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    if (!(await ensureServiceAccessible(req.user, account.serviceId, res))) return;
    const proj = account.projects.id(req.params.projectId);
    if (!proj) return res.status(404).json({ success: false, message: 'Không tìm thấy project' });
    if (!proj.userId || String(proj.userId) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền xóa project này' });
    }
    proj.deleteOne();
    await account.save();
    (() => { const _p = { serviceId: String(account.serviceId), accountId: String(account._id), action: 'project-delete' }; if (_p && _p.serviceId) toService(String(_p.serviceId), 'accounts:changed', _p); if (_p && _p.accountId) toAccount(String(_p.accountId), 'accounts:changed', _p); })()
    res.json({ success: true, projects: scopedProjects(account, req.user) });
  } catch (e) { next(e); }
};

// ---------- 2FA (TOTP) ----------

// Admin lưu secret TOTP (base32) cho account. Không log secret, chỉ trả về
// { configured, label } — secret nằm mã hoá trong DB.
exports.saveTwofa = async (req, res, next) => {
  try {
    const { secret, label, clear } = req.body || {};
    const account = await Account.findById(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    if (!(await ensureServiceAccessible(req.user, account.serviceId, res))) return;

    // Xoá cấu hình 2FA
    if (clear === true) {
      account.twofa = { secretEnc: '', label: '', configured: false };
      await account.save();
      await AuditLog.create({
        userId: req.user._id, action: 'UPDATE_2FA', targetType: 'account', targetId: account._id,
        details: `Xoá cấu hình 2FA cho "${account.label}"`, ipAddress: req.ip,
      });
      return res.json({ success: true, twofa: { configured: false, label: '' } });
    }

    const rawSecret = String(secret || '').trim();
    // Cho phép giữ secret cũ nếu client không gửi secret mới (chỉ đổi label)
    if (!rawSecret && !(account.twofa && account.twofa.configured)) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập secret 2FA (base32)' });
    }
    if (rawSecret) {
      const cleaned = rawSecret.replace(/\s+/g, '').replace(/-/g, '');
      if (!isValidBase32Secret(cleaned)) {
        return res.status(400).json({ success: false, code: 'BAD_2FA_SECRET', message: 'Secret 2FA không hợp lệ (phải là chuỗi base32, tối thiểu 16 ký tự).' });
      }
      // Test sinh mã ngay để chắc secret dùng được
      try { totp(cleaned); }
      catch (_) { return res.status(400).json({ success: false, code: 'BAD_2FA_SECRET', message: 'Không sinh được mã 2FA từ secret này.' }); }
      account.twofa = {
        secretEnc: encrypt(cleaned),
        label: String(label || account.twofa?.label || '').trim().slice(0, 80),
        configured: true,
      };
    } else {
      // Chỉ đổi label
      account.twofa.label = String(label || '').trim().slice(0, 80);
    }
    await account.save();
    await AuditLog.create({
      userId: req.user._id, action: 'UPDATE_2FA', targetType: 'account', targetId: account._id,
      details: `Cập nhật cấu hình 2FA cho "${account.label}"`, ipAddress: req.ip,
    });
    res.json({ success: true, twofa: { configured: !!account.twofa.configured, label: account.twofa.label || '' } });
  } catch (e) { next(e); }
};

// Sinh mã TOTP hiện tại cho account. Yêu cầu service bật twofaEnabled,
// account đã cấu hình secret, và user có quyền (admin hoặc __twofa__).
// Kết quả HOÀN TOÀN ĐỘC LẬP giữa các account (tính từ secret riêng của account đó).
exports.getTwofaCode = async (req, res, next) => {
  try {
    const account = await Account.findById(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    if (!(await ensureServiceAccessible(req.user, account.serviceId, res))) return;

    // Chặn user thường khi account đã bị người khác claim
    if (account.claim && account.claim.userId
        && String(account.claim.userId) !== String(req.user._id)
        && req.user.role !== 'admin') {
      return res.status(423).json({ success: false, code: 'ALREADY_CLAIMED', message: 'Tài khoản này đã có người sở hữu' });
    }

    const service = await Service.findById(account.serviceId).select('settings');
    if (!service?.settings?.twofaEnabled) {
      return res.status(400).json({ success: false, code: 'TWOFA_DISABLED', message: 'Dịch vụ chưa bật 2FA' });
    }

    // Kiểm tra quyền __twofa__ (admin luôn qua). Reuse cơ chế approvedFields
    // đã tính ở AccessRequest — query trực tiếp cho endpoint này để không phụ
    // thuộc mask helper.
    if (req.user.role !== 'admin') {
      const has = await AccessRequest.exists({
        requesterId: req.user._id,
        accountId: account._id,
        status: 'approved',
        expiresAt: { $gt: new Date() },
        $or: [
          { grantedFields: '__twofa__' },
          { grantedFields: '__account__' },
          { fieldKey: '__twofa__' },
          { fieldKey: '__account__' },
        ],
      });
      if (!has) {
        return res.status(403).json({ success: false, code: 'NO_PERMISSION', message: 'Bạn chưa được cấp quyền Get 2FA cho tài khoản này' });
      }
    }

    if (!account.twofa || !account.twofa.configured || !account.twofa.secretEnc) {
      return res.status(400).json({ success: false, code: 'TWOFA_NOT_CONFIGURED', message: 'Admin chưa cấu hình 2FA cho tài khoản này' });
    }

    let secret;
    try { secret = decryptOrThrow(account.twofa.secretEnc, 'Secret 2FA'); }
    catch (_) { return res.status(400).json({ success: false, code: 'TWOFA_DECRYPT_FAILED', message: 'Không giải mã được secret 2FA. Vui lòng nhập lại.' }); }

    let result;
    try { result = totp(secret); }
    catch (_) { return res.status(400).json({ success: false, code: 'TWOFA_BAD_SECRET', message: 'Secret 2FA đã lưu không hợp lệ, vui lòng cập nhật lại.' }); }

    await AuditLog.create({
      userId: req.user._id, action: 'GET_2FA', targetType: 'account', targetId: account._id,
      details: `Lấy mã 2FA cho "${account.label}"`, ipAddress: req.ip,
    });

    res.json({
      success: true,
      twofa: {
        code: result.code,
        period: result.period,
        epoch: result.epoch,
        remaining: result.remaining,
        label: account.twofa.label || '',
      },
    });
  } catch (e) { next(e); }
};
