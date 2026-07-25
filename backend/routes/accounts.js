const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/accountController');
const { protect } = require('../middleware/auth');
const { admin } = require('../middleware/admin');
const { requireServiceAdminFromBody, requireServiceAdminFromAccount } = require('../middleware/serviceAdmin');
const { imapLimiter } = require('../middleware/rateLimiter');

router.use(protect);

router.get('/check-duplicate', ctrl.checkDuplicate);
router.get('/mine', ctrl.listMyClaims);
router.get('/service/:serviceId', ctrl.getAccountsByService);
router.get('/:id', ctrl.getAccountById);
router.get('/:id/field/:fieldKey', ctrl.getDecryptedField);

// IMAP config & test — service admin (global admin hoặc quyền quản trị service public)
router.post('/:id/imap', requireServiceAdminFromAccount, ctrl.saveImap);
router.post('/:id/imap/test', requireServiceAdminFromAccount, imapLimiter, ctrl.testImap);

// OTP / Mail — any authenticated user with access
router.post('/:id/otp', imapLimiter, ctrl.getOtp);
router.get('/:id/mails', imapLimiter, ctrl.listMails);
router.get('/:id/mails/:uid', imapLimiter, ctrl.getMail);

// 2FA (TOTP)
router.post('/:id/twofa', requireServiceAdminFromAccount, ctrl.saveTwofa);
router.post('/:id/twofa/code', imapLimiter, ctrl.getTwofaCode);

// Claim (Kho Acc)
router.post('/:id/claim', ctrl.claimAccount);
router.post('/:id/release', ctrl.releaseAccount);

// Projects gắn với account (bất kỳ user đã đăng nhập)
router.post('/:id/projects', ctrl.addProject);
router.put('/:id/projects/:projectId', ctrl.updateProject);
router.delete('/:id/projects/:projectId', ctrl.deleteProject);

// Thêm / sửa / xoá account — service admin cho service tương ứng.
router.post('/', requireServiceAdminFromBody, ctrl.createAccount);
router.put('/:id', requireServiceAdminFromAccount, ctrl.updateAccount);
router.delete('/:id', requireServiceAdminFromAccount, ctrl.deleteAccount);

module.exports = router;
