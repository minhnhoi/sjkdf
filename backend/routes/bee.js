const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const c = require('../controllers/beeController');

router.use(protect);
router.post('/chat', c.chat);

module.exports = router;
