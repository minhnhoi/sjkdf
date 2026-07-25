const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const c = require('../controllers/aiKeysController');

router.use(protect);
router.get('/providers', c.listProviders);
router.get('/', c.list);
router.post('/', c.create);
router.patch('/:id', c.update);
router.delete('/:id', c.remove);
router.post('/:id/check', c.checkQuota);

router.get('/config/me', c.getConfig);
router.put('/config/me', c.updateConfig);

module.exports = router;
