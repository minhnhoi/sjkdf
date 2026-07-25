const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { admin } = require('../middleware/admin');
const ctl = require('../controllers/musicController');

// Sảnh chờ (không đăng nhập): GET public, PUT chỉ admin.
router.get('/lobby', ctl.getLobby);
router.put('/lobby', protect, admin, ctl.saveLobby);

// Playlist cá nhân của user đã đăng nhập.
router.get('/me', protect, ctl.getMine);
router.put('/me', protect, ctl.saveMine);

module.exports = router;
