const admin = (req, res, next) => {
  if (req.user && req.user.role === 'admin') {
    next();
  } else {
    return res.status(403).json({ success: false, message: 'Bạn không có quyền admin để thực hiện thao tác này' });
  }
};

module.exports = { admin };
