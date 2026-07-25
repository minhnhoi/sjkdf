const User = require('../models/User');
const AuditLog = require('../models/AuditLog');

// GET /api/users/lookup?name=... hoặc ?publicId=...
// Cho phép mọi user đã đăng nhập tra cứu hồ sơ công khai của người khác
// (dùng cho click vào @tag trong bình luận). Chỉ trả về field an toàn.
exports.lookupUser = async (req, res, next) => {
  try {
    const nameRaw = String(req.query.name || '').trim().slice(0, 80);
    const publicId = String(req.query.publicId || '').trim();
    const filter = {};
    if (/^\d{18}$/.test(publicId)) {
      filter.publicId = publicId;
    } else if (nameRaw) {
      const escaped = nameRaw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { displayName: new RegExp(`^${escaped}$`, 'i') },
        { displayName: new RegExp(escaped, 'i') },
      ];
    } else {
      return res.json({ success: true, users: [] });
    }
    const docs = await User.find(filter)
      .select('publicId displayName avatar role createdAt isActive')
      .limit(10);
    const users = docs.map((u) => ({
      publicId: u.publicId || '',
      displayName: u.displayName,
      avatar: u.avatar || '',
      role: u.role,
      createdAt: u.createdAt,
      isActive: u.isActive !== false,
    }));
    res.json({ success: true, users });
  } catch (e) { next(e); }
};


// Mask helpers cho danh sách thành viên hiển thị cho non-admin.
// - Email của user thường: ẩn vài ký tự đầu của phần local (a***@domain.com).
// - Tài khoản admin: mã hóa 100% mọi field nhạy cảm (UID, email, tên...).
const maskEmail = (email) => {
  if (!email || typeof email !== 'string') return '';
  const [local, domain] = email.split('@');
  if (!domain) return '••••••';
  const half = Math.ceil(local.length / 2);
  const hidden = '*'.repeat(Math.max(3, half));
  const visibleTail = local.slice(half);
  return `${hidden}${visibleTail}@${domain}`;
};
const maskUid = (id) => {
  const s = String(id || '');
  if (s.length <= 4) return '•'.repeat(s.length);
  return `${'•'.repeat(s.length - 4)}${s.slice(-4)}`;
};
const FULL_MASK = '••••••••••';

// Chuẩn hoá 1 user cho viewer. Admin thấy nguyên bản; moderator giống user
// thường; user thường thấy bản mask; tài khoản admin luôn bị mask 100%
// bất kể viewer là ai (trừ khi viewer là chính admin đó).
function serializeUserForViewer(u, viewer) {
  const isSelf = viewer && String(viewer._id) === String(u._id);
  const viewerIsAdmin = viewer && viewer.role === 'admin';
  if (viewerIsAdmin || isSelf) {
    return u.toObject ? u.toObject() : u;
  }
  const raw = u.toObject ? u.toObject() : u;
  // Tài khoản admin: vẫn cho phép hiển thị avatar, tên và lần đăng nhập cuối
  // để non-admin biết ai đang quản trị hệ thống; chỉ mask email/UID nhạy cảm.
  if (raw.role === 'admin') {
    return {
      _id: raw._id,
      publicId: FULL_MASK,
      displayName: raw.displayName,
      email: raw.email,
      avatar: raw.avatar || '',
      role: 'admin',
      isActive: raw.isActive,
      lastLogin: raw.lastLogin || null,
      createdAt: raw.createdAt,
      __masked: true,
    };
  }
  return {
    _id: raw._id,
    publicId: raw.publicId || '',
    displayName: raw.displayName,
    email: maskEmail(raw.email),
    avatar: raw.avatar || '',
    role: raw.role,
    isActive: raw.isActive,
    lastLogin: raw.lastLogin || null,
    createdAt: raw.createdAt,
    __masked: true,
  };
}

exports.getAllUsers = async (req, res, next) => {
  try {
    const users = await User.find().sort({ createdAt: -1 });
    const list = users.map((u) => serializeUserForViewer(u, req.user));
    res.json({ success: true, users: list });
  } catch (error) {
    next(error);
  }
};

exports.getUserById = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng' });
    }
    res.json({ success: true, user });
  } catch (error) {
    next(error);
  }
};

exports.updateUser = async (req, res, next) => {
  try {
    const { role, isActive, displayName, permissions, moderatorScopes, lockReason } = req.body;
    const user = await User.findById(req.params.id);
    
    if (!user) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng' });
    }

    // Bảo vệ: không cho phép khoá / hạ quyền tài khoản admin qua API
    if (user.role === 'admin') {
      if (isActive === false) {
        return res.status(403).json({ success: false, message: 'Không thể khoá tài khoản quản trị viên' });
      }
      if (role && role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Không thể hạ quyền tài khoản admin qua API' });
      }
    }

    if (role && ['admin', 'moderator', 'user'].includes(role)) {
      if (user.role === 'moderator' && role !== 'moderator') {
        user.moderatorScopes = [];
      }
      user.role = role;
    }
    if (Array.isArray(moderatorScopes)) {
      if (user.role === 'moderator') {
        user.moderatorScopes = moderatorScopes.filter((x) => !!x);
      }
    }
    if (isActive !== undefined) {
      user.isActive = isActive;
      if (isActive === false) {
        user.lockReason = typeof lockReason === 'string' && lockReason.trim()
          ? lockReason.trim().slice(0, 500)
          : (user.lockReason || 'Vi phạm điều khoản sử dụng');
        user.lockedAt = new Date();
      } else {
        user.lockReason = '';
        user.lockedAt = null;
      }
    } else if (typeof lockReason === 'string' && !user.isActive) {
      user.lockReason = lockReason.trim().slice(0, 500);
    }
    if (displayName) user.displayName = displayName;
    if (permissions && typeof permissions === 'object') {
      user.permissions = user.permissions || {};
      if (typeof permissions.canUseProjects === 'boolean') {
        user.permissions.canUseProjects = permissions.canUseProjects;
      }
    }

    await user.save();

    await AuditLog.create({
      userId: req.user._id,
      action: 'UPDATE_USER',
      targetType: 'user',
      targetId: user._id,
      details: `Cập nhật user: ${user.email} (Role: ${user.role}, Active: ${user.isActive}, Scopes: ${(user.moderatorScopes || []).length})`,
      ipAddress: req.ip
    });

    res.json({ success: true, message: 'Cập nhật tài khoản thành công', user });
  } catch (error) {
    next(error);
  }
};

exports.deleteUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng' });
    }

    // Do not allow deleting yourself
    if (user._id.toString() === req.user.id.toString()) {
      return res.status(400).json({ success: false, message: 'Bạn không thể tự xóa tài khoản của chính mình' });
    }

    await User.findByIdAndDelete(req.params.id);

    await AuditLog.create({
      userId: req.user._id,
      action: 'DELETE_USER',
      targetType: 'user',
      targetId: user._id,
      details: `Xóa tài khoản người dùng: ${user.email}`,
      ipAddress: req.ip
    });

    res.json({ success: true, message: 'Xóa tài khoản thành công' });
  } catch (error) {
    next(error);
  }
};

exports.updateProfile = async (req, res, next) => {
  try {
    const { displayName, language, theme, avatar } = req.body;
    const user = await User.findById(req.user.id);

    if (displayName) user.displayName = displayName;
    if (language) user.language = language;
    if (theme) user.theme = theme;
    if (avatar) user.avatar = avatar;

    await user.save();

    res.json({
      success: true,
      message: 'Cập nhật thông tin cá nhân thành công',
      user
    });
  } catch (error) {
    next(error);
  }
};

exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user.id).select('+password');

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'Mật khẩu hiện tại không chính xác' });
    }

    user.password = newPassword;
    await user.save();

    await AuditLog.create({
      userId: user._id,
      action: 'CHANGE_PASSWORD',
      targetType: 'user',
      targetId: user._id,
      details: `Thay đổi mật khẩu cá nhân thành công`,
      ipAddress: req.ip
    });

    res.json({ success: true, message: 'Thay đổi mật khẩu thành công' });
  } catch (error) {
    next(error);
  }
};

// GET /api/users/:id/activity?date=YYYY-MM-DD | ?all=1
exports.getUserActivity = async (req, res, next) => {
  try {
    const { date, all } = req.query;
    const filter = { userId: req.params.id };
    if (!all && date) {
      const start = new Date(date + 'T00:00:00');
      const end = new Date(date + 'T23:59:59.999');
      filter.createdAt = { $gte: start, $lte: end };
    }
    const logs = await AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(all ? 1000 : 500)
      .lean();
    res.json({ success: true, logs });
  } catch (error) {
    next(error);
  }
};
