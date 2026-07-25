const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/serviceAccessController');
const { protect } = require('../middleware/auth');
const { admin } = require('../middleware/admin');

router.use(protect);

router.post('/', ctrl.createRequest);
router.get('/', ctrl.listRequests);
router.get('/mine/:serviceId', ctrl.getMyStatus);
router.delete('/:id', ctrl.cancelRequest);

router.put('/:id/review', admin, ctrl.reviewRequest);
router.post('/:id/revoke', admin, ctrl.revokeRequest);

module.exports = router;
