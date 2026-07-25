const express = require('express');
const router = express.Router();
const { getAllUsers, getUserById, updateUser, deleteUser, updateProfile, changePassword, getUserActivity, lookupUser } = require('../controllers/userController');
const { protect } = require('../middleware/auth');
const { admin } = require('../middleware/admin');

// All routes here need authentication
router.use(protect);

router.put('/profile', updateProfile);
router.put('/change-password', changePassword);

// Tra cứu hồ sơ công khai (mọi user đã đăng nhập) — phải đặt TRƯỚC '/:id'
router.get('/lookup', lookupUser);

// Admin-only routes
// Danh sách thành viên: mọi user đã đăng nhập đều xem được (controller sẽ
// mask thông tin nhạy cảm & ẩn 100% thông tin tài khoản admin cho non-admin).
router.get('/', getAllUsers);
router.get('/:id', admin, getUserById);
router.get('/:id/activity', admin, getUserActivity);
router.put('/:id', admin, updateUser);
router.delete('/:id', admin, deleteUser);

module.exports = router;
