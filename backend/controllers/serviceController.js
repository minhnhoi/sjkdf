const Service = require('../models/Service');
const Account = require('../models/Account');
const AuditLog = require('../models/AuditLog');
const { encrypt, decrypt } = require('../utils/encryption');
const { broadcast } = require('../utils/realtime');
const { sendOtpEmail } = require('../utils/mailer');

exports.getAllServices = async (req, res, next) => {
  try {
    // User thường VẪN thấy service đã khóa (isLocked=true) nhưng không thao tác
    // được (mọi endpoint account-level đều 403 SERVICE_LOCKED cho non-admin).
    const services = await Service.find({}).populate('createdBy', 'displayName email');
    const isAdmin = req.user && req.user.role === 'admin';

    // Add account count to each service response
    const servicesWithCount = await Promise.all(services.map(async (service) => {
      const accountCount = await Account.countDocuments({ serviceId: service._id });
      const obj = service.toObject();
      // Ẩn secret SMTP với non-admin.
      if (!isAdmin && obj.settings) {
        delete obj.settings.smtpPass;
      }
      return { ...obj, accountCount };
    }));

    res.json({ success: true, services: servicesWithCount });
  } catch (error) {
    next(error);
  }
};

exports.getServiceById = async (req, res, next) => {
  try {
    const service = await Service.findById(req.params.id).populate('createdBy', 'displayName email');
    if (!service) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy dịch vụ' });
    }

    // Cho phép user xem metadata service kể cả khi đã khoá — nhưng mọi thao tác
    // với account bên trong đều bị chặn ở accountController (SERVICE_LOCKED).
    // Check if user is admin. If not, hide SMTP credentials
    const serviceObj = service.toObject();
    if (req.user.role !== 'admin') {
      if (serviceObj.settings) {
        delete serviceObj.settings.smtpPass;
      }
    } else {
      // Decrypt credentials for Admin view
      if (serviceObj.settings && serviceObj.settings.smtpPass) {
        serviceObj.settings.smtpPass = decrypt(serviceObj.settings.smtpPass);
      }
    }

    res.json({ success: true, service: serviceObj });
  } catch (error) {
    next(error);
  }
};

exports.createService = async (req, res, next) => {
  try {
    const { name, description, icon, color, fields, settings, isLocked, isPublic } = req.body;

    if (name) {
      const escaped = String(name).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const dup = await Service.findOne({ name: { $regex: `^${escaped}$`, $options: 'i' } });
      if (dup) {
        return res.status(409).json({ success: false, code: 'DUPLICATE_SERVICE', message: 'Tên dịch vụ đã tồn tại. Vui lòng chọn tên khác.' });
      }
    }

    const svcSettings = {};
    if (settings && typeof settings === 'object') {
      if (settings.otpEnabled !== undefined) svcSettings.otpEnabled = !!settings.otpEnabled;
      if (settings.mailEnabled !== undefined) svcSettings.mailEnabled = !!settings.mailEnabled;
      if (settings.twofaEnabled !== undefined) svcSettings.twofaEnabled = !!settings.twofaEnabled;
    }

    const service = await Service.create({
      name,
      description,
      icon,
      color,
      fields: fields || [],
      isLocked: !!isLocked,
      isPublic: !!isPublic,
      ...(Object.keys(svcSettings).length ? { settings: svcSettings } : {}),
      createdBy: req.user._id
    });

    await AuditLog.create({
      userId: req.user._id,
      action: 'CREATE_SERVICE',
      targetType: 'service',
      targetId: service._id,
      details: `Tạo dịch vụ mới: ${name}`,
      ipAddress: req.ip
    });

    broadcast('services:changed', { serviceId: String(service._id), action: 'create' });
    broadcast('dashboard:changed', {});
    res.status(201).json({ success: true, message: 'Tạo thẻ dịch vụ thành công', service });
  } catch (error) {
    next(error);
  }
};

exports.updateService = async (req, res, next) => {
  try {
    const { name, description, icon, color, fields, settings, isLocked, isPublic } = req.body;
    const service = await Service.findById(req.params.id);

    if (!service) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy dịch vụ' });
    }

    if (name && name !== service.name) {
      const escaped = String(name).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const dup = await Service.findOne({ _id: { $ne: service._id }, name: { $regex: `^${escaped}$`, $options: 'i' } });
      if (dup) {
        return res.status(409).json({ success: false, code: 'DUPLICATE_SERVICE', message: 'Tên dịch vụ đã tồn tại. Vui lòng chọn tên khác.' });
      }
    }

    if (name) service.name = name;
    if (description !== undefined) service.description = description;
    if (icon) service.icon = icon;
    if (color) service.color = color;
    if (fields) service.fields = fields;
    if (isLocked !== undefined) service.isLocked = !!isLocked;
    if (isPublic !== undefined) service.isPublic = !!isPublic;

    // Cho phép chỉnh 2 toggle chính từ modal Sửa dịch vụ. Các cấu hình khác
    // (SMTP, OTP TTL,...) tiếp tục được quản lý ở tab "Cấu hình dịch vụ".
    if (settings && typeof settings === 'object') {
      const cur = service.settings || {};
      if (settings.otpEnabled !== undefined) cur.otpEnabled = !!settings.otpEnabled;
      if (settings.mailEnabled !== undefined) cur.mailEnabled = !!settings.mailEnabled;
      if (settings.twofaEnabled !== undefined) cur.twofaEnabled = !!settings.twofaEnabled;
      service.settings = cur;
    }

    await service.save();

    await AuditLog.create({
      userId: req.user._id,
      action: 'UPDATE_SERVICE',
      targetType: 'service',
      targetId: service._id,
      details: `Cập nhật dịch vụ: ${service.name}`,
      ipAddress: req.ip
    });

    broadcast('services:changed', { serviceId: String(service._id), action: 'update' });
    res.json({ success: true, message: 'Cập nhật dịch vụ thành công', service });
  } catch (error) {
    next(error);
  }
};

exports.updateServiceSettings = async (req, res, next) => {
  try {
    const { smtpHost, smtpPort, smtpUser, smtpPass, mailFromName, otpTtlMinutes, otpMaxScan, otpAutoLatest, otpEnabled, mailEnabled, otpAllowedSendersEnabled, otpConditionalEmailEnabled, twofaEnabled } = req.body;
    const service = await Service.findById(req.params.id);

    if (!service) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy dịch vụ' });
    }

    const prev = service.settings || {};
    const clamp = (v, min, max, def) => {
      const n = Number(v);
      if (Number.isNaN(n)) return def;
      return Math.min(max, Math.max(min, n));
    };

    // Encrypt secrets before saving
    const settings = {
      smtpHost: smtpHost || '',
      smtpPort: smtpPort || 587,
      smtpUser: smtpUser || '',
      smtpPass: smtpPass ? encrypt(smtpPass) : (prev.smtpPass || ''),
      mailFromName: String(mailFromName || '').trim(),
      otpTtlMinutes: clamp(otpTtlMinutes, 1, 120, prev.otpTtlMinutes || 10),
      otpMaxScan: clamp(otpMaxScan, 3, 50, prev.otpMaxScan || 15),
      otpAutoLatest: otpAutoLatest === undefined ? (prev.otpAutoLatest !== false) : !!otpAutoLatest,
      otpEnabled: otpEnabled === undefined ? (prev.otpEnabled !== false) : !!otpEnabled,
      mailEnabled: mailEnabled === undefined ? (prev.mailEnabled !== false) : !!mailEnabled,
      otpAllowedSendersEnabled: otpAllowedSendersEnabled === undefined ? (prev.otpAllowedSendersEnabled !== false) : !!otpAllowedSendersEnabled,
      otpConditionalEmailEnabled: otpConditionalEmailEnabled === undefined ? (prev.otpConditionalEmailEnabled === true) : !!otpConditionalEmailEnabled,
      twofaEnabled: twofaEnabled === undefined ? (prev.twofaEnabled === true) : !!twofaEnabled,
    };

    service.settings = settings;
    await service.save();

    await AuditLog.create({
      userId: req.user._id,
      action: 'UPDATE_SERVICE_SETTINGS',
      targetType: 'service',
      targetId: service._id,
      details: `Cập nhật cấu hình nâng cao dịch vụ: ${service.name}`,
      ipAddress: req.ip
    });

    broadcast('services:changed', { serviceId: String(req.params.id), action: 'settings' });
    res.json({ success: true, message: 'Cập nhật cấu hình dịch vụ thành công' });
  } catch (error) {
    next(error);
  }
};

exports.deleteService = async (req, res, next) => {
  try {
    const service = await Service.findById(req.params.id);
    if (!service) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy dịch vụ' });
    }

    // Delete accounts inside this service
    await Account.deleteMany({ serviceId: service._id });
    await Service.findByIdAndDelete(req.params.id);

    await AuditLog.create({
      userId: req.user._id,
      action: 'DELETE_SERVICE',
      targetType: 'service',
      targetId: service._id,
      details: `Xóa dịch vụ: ${service.name} và toàn bộ tài khoản liên quan`,
      ipAddress: req.ip
    });

    broadcast('services:changed', { serviceId: String(req.params.id), action: 'delete' });
    broadcast('accounts:changed', { serviceId: String(req.params.id), action: 'service-delete' });
    broadcast('dashboard:changed', {});
    res.json({ success: true, message: 'Xóa dịch vụ thành công' });
  } catch (error) {
    next(error);
  }
};

// Gửi 1 email test bằng SMTP của dịch vụ (nếu có), fallback SMTP .env.
exports.testServiceMail = async (req, res, next) => {
  try {
    const to = String((req.body && req.body.to) || '').trim();
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return res.status(400).json({ success: false, message: 'Email nhận không hợp lệ' });
    }
    const service = await Service.findById(req.params.id);
    if (!service) return res.status(404).json({ success: false, message: 'Không tìm thấy dịch vụ' });

    const code = String(Math.floor(100000 + Math.random() * 900000));
    const result = await sendOtpEmail({ to, code, purpose: 'register', service });

    await AuditLog.create({
      userId: req.user._id,
      action: 'TEST_SERVICE_MAIL',
      targetType: 'service',
      targetId: service._id,
      details: `Gửi mail test dịch vụ ${service.name} tới ${to} (via=${result.via || 'env'})`,
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: `Đã gửi mail test tới ${to}${result.via ? ` (SMTP: ${result.via})` : ''}`,
      via: result.via || null,
    });
  } catch (error) {
    console.error('[testServiceMail]', error && error.message);
    return res.status(500).json({ success: false, message: `Gửi mail test thất bại: ${error.message}` });
  }
};
