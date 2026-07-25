const express = require('express');
const router = express.Router();
const c = require('../controllers/cloudinaryController');
const { protect } = require('../middleware/auth');
const { admin } = require('../middleware/admin');

router.use(protect);

// Upload flow — mọi user đã đăng nhập đều dùng được
router.post('/signature', c.getSignature);
router.post('/commit', c.commit);

// Quản trị kho — admin only
router.get('/buckets', admin, c.listBuckets);
router.post('/buckets', admin, c.createBucket);
router.patch('/buckets/:id', admin, c.updateBucket);
router.delete('/buckets/:id', admin, c.deleteBucket);
router.post('/buckets/:id/reset', admin, c.resetUsage);
router.post('/buckets/:id/sync', admin, c.syncFromCloudinary);
router.post('/buckets/:id/ping', admin, c.pingOne);
router.post('/buckets/ping-all', admin, c.pingAll);
router.post('/destroy', admin, c.destroy);

module.exports = router;
