const jwt = require('jsonwebtoken');
const User = require('../models/User');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  // Fail fast — không cho phép fallback secret hardcoded (nếu không sẽ có
  // thể forge JWT dễ dàng khi thiếu ENV).
  throw new Error('JWT_SECRET is required and must be at least 32 chars. Refuse to start.');
}


const protect = async (req, res, next) => {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ success: false, message: 'Không có quyền truy cập, vui lòng đăng nhập' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.id).select('+role');
    
    if (!user) {
      return res.status(404).json({ success: false, message: 'Người dùng không tồn tại' });
    }
    
    if (!user.isActive) {
      return res.status(403).json({ success: false, message: 'Tài khoản đã bị vô hiệu hóa' });
    }
    if (user.bannedUntil && user.bannedUntil > new Date()) {
      const secs = Math.ceil((user.bannedUntil - new Date()) / 1000);
      return res.status(403).json({
        success: false,
        code: 'BANNED',
        message: `Tài khoản đang bị tạm khoá${user.bannedReason ? ` (${user.bannedReason})` : ''}. Hết hạn sau ${Math.ceil(secs / 60)} phút.`,
        bannedUntil: user.bannedUntil,
      });
    }



    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ success: false, message: 'Token không hợp lệ hoặc đã hết hạn' });
  }
};

module.exports = { protect };
