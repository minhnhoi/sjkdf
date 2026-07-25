const express = require('express');
const router = express.Router();
const { list, distinctActions } = require('../controllers/auditLogController');
const { protect } = require('../middleware/auth');
const { admin } = require('../middleware/admin');

router.use(protect, admin);
router.get('/', list);
router.get('/actions', distinctActions);

module.exports = router;
