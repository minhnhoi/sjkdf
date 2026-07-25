const AccessRequest = require('../models/AccessRequest');
const Account = require('../models/Account');
const AuditLog = require('../models/AuditLog');
const { broadcast, toUser } = require('../utils/realtime');
const { postSystemDirect } = require('./messageController');

exports.createAccessRequest = async (req, res, next) => {
  try {
    const { accountId, serviceId, fieldKey, reason } = req.body;

    const account = await Account.findById(accountId);
    if (!account) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản tương ứng' });
    }

    // "Using lock": nếu tài khoản đang có (các) user KHÁC được cấp quyền còn
    // hiệu lực, không cho phép user mới gửi yêu cầu xin quyền. Khoá chỉ áp dụng
    // riêng cho account này — hết hạn/thu hồi thì mở lại.
    if (req.user.role !== 'admin') {
      const otherGranters = await AccessRequest.distinct('requesterId', {
        accountId,
        status: 'approved',
        expiresAt: { $gt: new Date() },
        requesterId: { $ne: req.user._id },
      });
      if (Array.isArray(otherGranters) && otherGranters.length > 0) {
        return res.status(423).json({
          success: false,
          code: 'USING_LOCKED',
          message: 'Tài khoản này đang được người dùng khác sử dụng. Vui lòng thử lại khi quyền của họ hết hạn hoặc bị thu hồi.',
        });
      }
    }

    // Check if there is already a pending or active approved request
    const existingRequest = await AccessRequest.findOne({
      requesterId: req.user._id,
      accountId,
      fieldKey,
      status: { $in: ['pending', 'approved'] }
    });

    if (existingRequest) {
      if (existingRequest.status === 'pending') {
        return res.status(400).json({ success: false, message: 'Yêu cầu truy cập trường này đang chờ duyệt' });
      } else if (existingRequest.expiresAt > new Date()) {
        return res.status(400).json({ success: false, message: 'Bạn đã có quyền xem trường này và quyền vẫn còn hiệu lực' });
      }
    }

    // Yêu cầu tổng ('__all__') => admin sẽ chọn các nhóm quyền khi duyệt.
    // Yêu cầu cho một trường cụ thể => mặc định cấp đúng trường đó.
    const grantedFields = fieldKey === '__all__' ? [] : [fieldKey];

    const request = await AccessRequest.create({
      requesterId: req.user._id,
      accountId,
      serviceId,
      fieldKey,
      grantedFields,
      reason,
      status: 'pending'
    });

    await AuditLog.create({
      userId: req.user._id,
      action: 'REQUEST_ACCESS',
      targetType: 'request',
      targetId: request._id,
      details: `Yêu cầu quyền xem trường "${fieldKey}" cho tài khoản "${account.label}"`,
      ipAddress: req.ip
    });

    broadcast('access:changed', { requestId: String(request._id), status: 'pending' });
    res.status(201).json({ success: true, message: 'Gửi yêu cầu truy cập thành công, vui lòng chờ Admin duyệt', request });
  } catch (error) {
    next(error);
  }
};

exports.getAllAccessRequests = async (req, res, next) => {
  try {
    let query = {};
    // Regular users can only see their own requests
    if (req.user.role !== 'admin') {
      query.requesterId = req.user._id;
    }

    let requests = await AccessRequest.find(query)
      .populate('requesterId', 'displayName email role')
      .populate('accountId', 'label')
      .populate('serviceId', 'name color icon isLocked')
      .sort({ createdAt: -1 });

    // Admin chỉ được xem các yêu cầu thuộc mục ghi (service) KHÔNG bị khoá.
    // User thường vẫn xem yêu cầu của chính mình như bình thường.
    if (req.user.role === 'admin') {
      requests = requests.filter((r) => !(r.serviceId && r.serviceId.isLocked));
    }

    res.json({ success: true, requests });
  } catch (error) {
    next(error);
  }
};

exports.getPendingCount = async (req, res, next) => {
  try {
    const count = await AccessRequest.countDocuments({ status: 'pending' });
    res.json({ success: true, count });
  } catch (error) {
    next(error);
  }
};

exports.reviewAccessRequest = async (req, res, next) => {
  try {
    const { status, durationHours, grantedFields } = req.body; // 'approved' or 'rejected'
    const request = await AccessRequest.findById(req.params.id);

    if (!request) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy yêu cầu truy cập' });
    }

    if (request.status !== 'pending') {
      return res.status(400).json({ success: false, message: 'Yêu cầu này đã được xử lý từ trước' });
    }

    request.status = status;
    request.reviewedBy = req.user._id;
    request.reviewedAt = new Date();

    if (status === 'approved') {
      // Các nhóm quyền được cấp: ưu tiên lựa chọn của admin, nếu không có thì
      // dùng grantedFields đã lưu, cuối cùng fallback về fieldKey.
      let granted = Array.isArray(grantedFields) && grantedFields.length
        ? grantedFields
        : (request.grantedFields && request.grantedFields.length ? request.grantedFields : [request.fieldKey]);
      request.grantedFields = granted;

      // Default: 2 hours approval duration unless customized
      const hours = parseInt(durationHours) || 2;
      request.expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);
    }

    await request.save();

    await AuditLog.create({
      userId: req.user._id,
      action: status === 'approved' ? 'APPROVE_REQUEST' : 'REJECT_REQUEST',
      targetType: 'request',
      targetId: request._id,
      details: `${status === 'approved' ? 'Duyệt' : 'Từ chối'} yêu cầu xem trường "${request.fieldKey}" (ID yêu cầu: ${request._id})`,
      ipAddress: req.ip
    });

    toUser(request.requesterId, 'notify', {
      id: String(request._id),
      type: status === 'approved' ? 'access_approved' : 'access_rejected',
      status,
      accountId: String(request.accountId),
      fieldKey: request.fieldKey,
      grantedFields: request.grantedFields || [],
      createdAt: new Date().toISOString(),
    });
    broadcast('access:changed', { requestId: String(request._id), status });
    if (status === 'rejected') {
      await postSystemDirect(
        request.requesterId,
        `Yêu cầu xem trường "${request.fieldKey}" của bạn đã bị TỪ CHỐI bởi admin.`,
        { type: 'access_rejected', requestId: String(request._id), fieldKey: request.fieldKey }
      );
    }
    res.json({ success: true, message: `Đã ${status === 'approved' ? 'duyệt' : 'từ chối'} yêu cầu xem thông tin`, request });
  } catch (error) {
    next(error);
  }
};

exports.cancelRequest = async (req, res, next) => {
  try {
    const request = await AccessRequest.findOne({
      _id: req.params.id,
      requesterId: req.user._id,
      status: 'pending'
    });

    if (!request) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy yêu cầu đang chờ duyệt' });
    }

    await AccessRequest.findByIdAndDelete(req.params.id);

    broadcast('access:changed', { requestId: String(req.params.id), status: 'cancelled' });
    res.json({ success: true, message: 'Hủy yêu cầu thành công' });
  } catch (error) {
    next(error);
  }
};

// Admin thu hồi một quyền đã được duyệt (đang còn hiệu lực hoặc đã hết hạn)
exports.revokeAccessRequest = async (req, res, next) => {
  try {
    const { reason } = req.body || {};
    const request = await AccessRequest.findById(req.params.id).populate('accountId', 'label');
    if (!request) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy yêu cầu truy cập' });
    }
    if (request.status !== 'approved') {
      return res.status(400).json({ success: false, message: 'Chỉ có thể thu hồi yêu cầu đã được duyệt' });
    }

    request.status = 'revoked';
    request.revokedBy = req.user._id;
    request.revokedAt = new Date();
    request.expiresAt = new Date(); // hết hiệu lực ngay lập tức
    if (reason) request.revokeReason = reason;
    await request.save();

    await AuditLog.create({
      userId: req.user._id,
      action: 'REVOKE_REQUEST',
      targetType: 'request',
      targetId: request._id,
      details: `Thu hồi quyền xem "${request.fieldKey}" cho tài khoản "${request.accountId?.label || request.accountId}"${reason ? ` - Lý do: ${reason}` : ''}`,
      ipAddress: req.ip
    });

    toUser(request.requesterId, 'notify', {
      id: String(request._id) + ':revoked',
      type: 'access_revoked',
      status: 'revoked',
      accountId: String(request.accountId?._id || request.accountId),
      fieldKey: request.fieldKey,
      grantedFields: request.grantedFields || [],
      reason: reason || '',
      createdAt: new Date().toISOString(),
    });
    broadcast('access:changed', { requestId: String(request._id), status: 'revoked' });
    await postSystemDirect(
      request.requesterId,
      `Quyền xem "${request.fieldKey}" cho tài khoản "${request.accountId?.label || ''}" đã bị THU HỒI.${reason ? ' Lý do: ' + reason : ''}`,
      { type: 'access_revoked', requestId: String(request._id), fieldKey: request.fieldKey, reason: reason || '' }
    );

    res.json({ success: true, message: 'Đã thu hồi quyền truy cập', request });
  } catch (error) {
    next(error);
  }
};

// POST /api/access-requests/bulk-review  { ids: [...], status, durationHours }
// Admin: duyệt/từ chối nhiều yêu cầu cùng lúc. Bỏ qua yêu cầu không ở trạng thái pending.
exports.bulkReview = async (req, res, next) => {
  try {
    const { ids, status, durationHours } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'Danh sách ids trống' });
    }
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: 'status không hợp lệ' });
    }
    const hours = parseInt(durationHours) || 720; // mặc định 1 tháng
    const now = new Date();
    const requests = await AccessRequest.find({ _id: { $in: ids }, status: 'pending' });
    const results = [];
    for (const r of requests) {
      r.status = status;
      r.reviewedBy = req.user._id;
      r.reviewedAt = now;
      if (status === 'approved') {
        if (!r.grantedFields || r.grantedFields.length === 0) r.grantedFields = [r.fieldKey];
        r.expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);
      }
      await r.save();
      results.push(String(r._id));

      await AuditLog.create({
        userId: req.user._id,
        action: status === 'approved' ? 'APPROVE_REQUEST' : 'REJECT_REQUEST',
        targetType: 'request',
        targetId: r._id,
        details: `[Hàng loạt] ${status === 'approved' ? 'Duyệt' : 'Từ chối'} yêu cầu "${r.fieldKey}"`,
        ipAddress: req.ip,
      });

      try {
        toUser(r.requesterId, 'notify', {
          id: String(r._id),
          type: status === 'approved' ? 'access_approved' : 'access_rejected',
          status,
          accountId: String(r.accountId),
          fieldKey: r.fieldKey,
          grantedFields: r.grantedFields || [],
          createdAt: new Date().toISOString(),
        });
      } catch (_) {}
    }
    broadcast('access:changed', { bulk: true, count: results.length, status });
    res.json({
      success: true,
      message: `Đã xử lý ${results.length}/${ids.length} yêu cầu`,
      processed: results,
      skipped: ids.length - results.length,
    });
  } catch (error) { next(error); }
};

// Chạy định kỳ: tự động thu hồi các yêu cầu đã được duyệt nhưng đã hết hạn.
// Được gọi từ server.js (setInterval). Không phải HTTP endpoint.
exports.autoRevokeExpired = async () => {
  try {
    const now = new Date();
    const expired = await AccessRequest.find({ status: 'approved', expiresAt: { $lte: now } });
    if (!expired.length) return 0;
    for (const r of expired) {
      r.status = 'revoked';
      r.revokedAt = now;
      await r.save();
      try {
        await AuditLog.create({
          userId: r.reviewedBy || r.requesterId,
          action: 'AUTO_REVOKE_REQUEST',
          targetType: 'request',
          targetId: r._id,
          details: `Tự thu hồi quyền do hết hạn (field: ${r.fieldKey})`,
        });
        toUser(r.requesterId, 'notify', {
          id: String(r._id),
          type: 'access_expired',
          accountId: String(r.accountId),
          fieldKey: r.fieldKey,
          createdAt: now.toISOString(),
        });
      } catch (_) {}
    }
    broadcast('access:changed', { autoRevoked: expired.length });
    console.log(`[cron] Auto-revoked ${expired.length} expired access request(s)`);
    return expired.length;
  } catch (err) {
    console.error('[cron] autoRevokeExpired error:', err.message);
    return 0;
  }
};
