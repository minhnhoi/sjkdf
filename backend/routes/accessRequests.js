const express = require('express');
const router = express.Router();
const { createAccessRequest, getAllAccessRequests, getPendingCount, reviewAccessRequest, cancelRequest, revokeAccessRequest, bulkReview } = require('../controllers/accessRequestController');
const { protect } = require('../middleware/auth');
const { admin } = require('../middleware/admin');
const {
  accessRequestClusterLimiter,
  accessRequestCreateLimiter,
  accessRequestBulkLimiter,
} = require('../middleware/rateLimiter');

// Cluster-level throttle cho toàn bộ /access-requests (áp dụng sau protect
// để userOrIpKey của các limiter con có thể tận dụng req.user).
router.use(protect);
router.use(accessRequestClusterLimiter);

// Create: siết theo user (chống spam admin bằng nhiều yêu cầu liên tiếp).
router.post('/', accessRequestCreateLimiter, createAccessRequest);
router.get('/', getAllAccessRequests);
router.delete('/:id', cancelRequest);

// Admin-only review endpoints
router.get('/pending/count', admin, getPendingCount);
router.put('/:id', admin, reviewAccessRequest);
router.post('/bulk-review', admin, accessRequestBulkLimiter, bulkReview);
router.post('/:id/revoke', admin, revokeAccessRequest);

module.exports = router;
