const express = require('express');
const router = express.Router();
const { getStats, getPublicStats } = require('../controllers/dashboardController');
const { protect } = require('../middleware/auth');

router.get('/stats', protect, getStats);
router.get('/public-stats', getPublicStats);

module.exports = router;
