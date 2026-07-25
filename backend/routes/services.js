const express = require('express');
const router = express.Router();
const { getAllServices, getServiceById, createService, updateService, updateServiceSettings, deleteService, testServiceMail } = require('../controllers/serviceController');
const { protect } = require('../middleware/auth');
const { admin } = require('../middleware/admin');

router.use(protect);

router.get('/', getAllServices);
router.get('/:id', getServiceById);

// Admin-only CRUD for services
router.post('/', admin, createService);
router.put('/:id', admin, updateService);
router.put('/:id/settings', admin, updateServiceSettings);
router.post('/:id/test-mail', admin, testServiceMail);
router.delete('/:id', admin, deleteService);

module.exports = router;
