const ServiceAccessRequest = require('../models/ServiceAccessRequest');
const Service = require('../models/Service');
const AuditLog = require('../models/AuditLog');
const { broadcast } = require('../utils/realtime');

// User: gửi yêu cầu mở quyền quản trị cho 1 service public.
exports.createRequest = async (req, res, next) => {
  try {
    const { serviceId, reason } = req.body || {};
    if (!serviceId) return res.status(400).json({ success: false, message: 'Thiếu serviceId' });
    const svc = await Service.findById(serviceId).select('name isPublic isLocked');
    if (!svc) return res.status(404).json({ success: false, message: 'Không tìm thấy dịch vụ' });
    if (svc.isLocked) return res.status(403).json({ success: false, message: 'Dịch vụ đang bị khoá' });
    if (!svc.isPublic) return res.status(400).json({ success: false, message: 'Dịch vụ này không mở công khai' });

    // Không cho tạo trùng khi đang có pending/approved.
    const existing = await ServiceAccessRequest.findOne({
      requesterId: req.user._id,
      serviceId,
      status: { $in: ['pending', 'approved'] },
    });
    if (existing) {
      return res.status(409).json({
        success: false,
        code: existing.status === 'approved' ? 'ALREADY_GRANTED' : 'ALREADY_PENDING',
        message: existing.status === 'approved'
          ? 'Bạn đã có quyền quản trị dịch vụ này'
          : 'Bạn đã gửi yêu cầu, vui lòng chờ admin duyệt',
      });
    }

    const doc = await ServiceAccessRequest.create({
      requesterId: req.user._id,
      serviceId,
      reason: (reason || '').toString().slice(0, 500),
      status: 'pending',
    });

    await AuditLog.create({
      userId: req.user._id,
      action: 'REQUEST_SERVICE_ADMIN',
      targetType: 'service',
      targetId: serviceId,
      details: `Yêu cầu quyền quản trị dịch vụ ${svc.name}`,
      ipAddress: req.ip,
    });

    broadcast('service-access:changed', { serviceId: String(serviceId), action: 'create' });
    res.status(201).json({ success: true, message: 'Đã gửi yêu cầu, chờ admin duyệt', request: doc });
  } catch (err) { next(err); }
};

// Cả admin lẫn user đều có thể gọi (user chỉ thấy của mình)
exports.listRequests = async (req, res, next) => {
  try {
    const isAdmin = req.user.role === 'admin';
    const filter = isAdmin ? {} : { requesterId: req.user._id };
    if (req.query.serviceId) filter.serviceId = req.query.serviceId;
    if (req.query.status) filter.status = req.query.status;
    const items = await ServiceAccessRequest.find(filter)
      .populate('requesterId', 'displayName email')
      .populate('serviceId', 'name icon color isPublic isLocked')
      .populate('reviewedBy', 'displayName email')
      .sort({ createdAt: -1 })
      .limit(500);
    res.json({ success: true, requests: items });
  } catch (err) { next(err); }
};

// User: xem trạng thái của chính mình cho 1 service.
exports.getMyStatus = async (req, res, next) => {
  try {
    const doc = await ServiceAccessRequest.findOne({
      requesterId: req.user._id,
      serviceId: req.params.serviceId,
    }).sort({ createdAt: -1 });
    res.json({ success: true, request: doc });
  } catch (err) { next(err); }
};

// Admin duyệt hoặc từ chối
exports.reviewRequest = async (req, res, next) => {
  try {
    const { action, note } = req.body || {};
    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ success: false, message: 'action không hợp lệ' });
    }
    const doc = await ServiceAccessRequest.findById(req.params.id).populate('serviceId', 'name');
    if (!doc) return res.status(404).json({ success: false, message: 'Không tìm thấy yêu cầu' });
    if (doc.status !== 'pending') {
      return res.status(400).json({ success: false, message: 'Yêu cầu đã được xử lý' });
    }
    doc.status = action === 'approve' ? 'approved' : 'rejected';
    doc.reviewedBy = req.user._id;
    doc.reviewedAt = new Date();
    doc.reviewNote = (note || '').toString().slice(0, 500);
    await doc.save();

    await AuditLog.create({
      userId: req.user._id,
      action: action === 'approve' ? 'APPROVE_SERVICE_ADMIN' : 'REJECT_SERVICE_ADMIN',
      targetType: 'service',
      targetId: doc.serviceId?._id || doc.serviceId,
      details: `${action === 'approve' ? 'Duyệt' : 'Từ chối'} yêu cầu quyền quản trị dịch vụ ${doc.serviceId?.name || ''}`,
      ipAddress: req.ip,
    });

    broadcast('service-access:changed', { serviceId: String(doc.serviceId?._id || doc.serviceId), action });
    res.json({ success: true, message: action === 'approve' ? 'Đã duyệt' : 'Đã từ chối', request: doc });
  } catch (err) { next(err); }
};

// Admin thu hồi quyền đã cấp.
exports.revokeRequest = async (req, res, next) => {
  try {
    const doc = await ServiceAccessRequest.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'Không tìm thấy' });
    doc.status = 'revoked';
    doc.reviewedBy = req.user._id;
    doc.reviewedAt = new Date();
    await doc.save();
    broadcast('service-access:changed', { serviceId: String(doc.serviceId), action: 'revoke' });
    res.json({ success: true, message: 'Đã thu hồi quyền' });
  } catch (err) { next(err); }
};

// User huỷ yêu cầu của chính mình.
exports.cancelRequest = async (req, res, next) => {
  try {
    const doc = await ServiceAccessRequest.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'Không tìm thấy' });
    if (String(doc.requesterId) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Không có quyền huỷ yêu cầu này' });
    }
    if (doc.status !== 'pending') {
      return res.status(400).json({ success: false, message: 'Yêu cầu đã được xử lý' });
    }
    await doc.deleteOne();
    broadcast('service-access:changed', { serviceId: String(doc.serviceId), action: 'cancel' });
    res.json({ success: true, message: 'Đã huỷ yêu cầu' });
  } catch (err) { next(err); }
};
