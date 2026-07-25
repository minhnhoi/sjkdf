const Account = require('../models/Account');
const Service = require('../models/Service');
const ServiceAccessRequest = require('../models/ServiceAccessRequest');

// Kiểm tra user có quyền quản trị cho service cụ thể (global admin, hoặc
// đã được duyệt ServiceAccessRequest cho service đó và service vẫn public).
async function hasServiceAdmin(user, serviceId) {
  if (!user || !serviceId) return false;
  if (user.role === 'admin') return true;
  const svc = await Service.findById(serviceId).select('isPublic isLocked');
  if (!svc) return false;
  if (svc.isLocked) return false; // service khóa -> chặn tuyệt đối
  // Service public CHỈ có nghĩa là user thường có thể nhìn thấy & gửi yêu cầu
  // quyền truy cập; KHÔNG tự động cấp toàn quyền. Chỉ ServiceAccessRequest
  // đã được admin duyệt mới cấp quyền quản trị cho user thường.
  const grant = await ServiceAccessRequest.findOne({
    requesterId: user._id,
    serviceId,
    status: 'approved',
  }).select('_id');
  return !!grant;
}

// Middleware cho POST /accounts (serviceId nằm trong body)
const requireServiceAdminFromBody = async (req, res, next) => {
  try {
    const serviceId = req.body && req.body.serviceId;
    if (!serviceId) {
      return res.status(400).json({ success: false, message: 'Thiếu serviceId' });
    }
    const ok = await hasServiceAdmin(req.user, serviceId);
    if (!ok) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền quản trị dịch vụ này' });
    }
    next();
  } catch (err) { next(err); }
};

// Middleware cho các route /accounts/:id (lookup account -> serviceId)
const requireServiceAdminFromAccount = async (req, res, next) => {
  try {
    const acc = await Account.findById(req.params.id).select('serviceId');
    if (!acc) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    }
    const ok = await hasServiceAdmin(req.user, acc.serviceId);
    if (!ok) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền quản trị dịch vụ này' });
    }
    req._serviceIdForAdmin = String(acc.serviceId);
    next();
  } catch (err) { next(err); }
};

module.exports = { hasServiceAdmin, requireServiceAdminFromBody, requireServiceAdminFromAccount };
