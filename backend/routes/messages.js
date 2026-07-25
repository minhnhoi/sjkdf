const express = require('express');
const router = express.Router();
const c = require('../controllers/messageController');
const { protect } = require('../middleware/auth');

router.use(protect);

// Feed
router.get('/broadcast', c.listBroadcast);
router.post('/broadcast', c.postBroadcast);
router.get('/broadcast/search', c.searchBroadcast);
router.patch('/broadcast/:id', c.editBroadcast);
router.delete('/broadcast/:id', c.deleteBroadcast);
router.post('/broadcast/:id/pin', c.pinBroadcast);
router.post('/broadcast/:id/seen', c.markSeenBroadcast);
router.get('/broadcast/:postId/comments', c.listComments);
router.post('/broadcast/:postId/comments', c.postComment);
router.post('/reactions/:id', c.toggleReaction);

// Direct
router.get('/direct/threads', c.listDirectThreads);
router.get('/direct', c.listDirect);
router.post('/direct', c.postDirect);

// Group chat (users nhắn với nhau — kiểm duyệt chặt)
router.get('/group', c.listGroup);
router.post('/group', c.postGroup);
router.delete('/group/:id', c.deleteGroup);

// Read state
router.post('/read', c.markRead);
router.get('/unread-count', c.unreadCount);

// Moderation
router.get('/mod/:userId', c.getModStatus);
router.post('/mod/:userId/warn', c.warnUser);
router.post('/mod/:userId/ban', c.banUser);
router.post('/mod/:userId/unban', c.unbanUser);

module.exports = router;
