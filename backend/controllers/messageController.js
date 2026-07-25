const Message = require('../models/Message');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const { broadcast, toUser, getIO } = require('../utils/realtime');
const {
  rateLimitOk, findBannedWord, sanitizeImages, computeExpiresAt,
} = require('../utils/messageGuards');
const { detectGroupViolation } = require('../utils/groupModeration');

const populateOpts = { path: 'fromUserId', select: 'displayName email avatar role publicId' };

const shape = (m) => {
  const doc = m.toObject ? m.toObject() : m;
  const from = doc.fromUserId && typeof doc.fromUserId === 'object' ? doc.fromUserId : null;
  const isDeleted = !!doc.deleted;
  return {
    _id: String(doc._id),
    channel: doc.channel,
    threadUserId: doc.threadUserId ? String(doc.threadUserId) : null,
    fromUserId: from ? String(from._id) : (doc.fromUserId ? String(doc.fromUserId) : null),
    fromPublicId: from ? (from.publicId || '') : '',
    fromRole: doc.fromRole,
    fromName: from ? (from.displayName || from.email) : (doc.fromName || ''),
    fromAvatar: from ? (from.avatar || '') : '',
    body: isDeleted ? '' : doc.body,
    imageUrl: isDeleted ? '' : (doc.imageUrl || ''),
    images: isDeleted ? [] : (doc.images || []),
    attachments: isDeleted ? [] : (doc.attachments || []),
    giftId: isDeleted ? '' : (doc.giftId || ''),
    iconEmoji: doc.iconEmoji || '',
    kind: doc.kind,
    systemMeta: doc.systemMeta || null,
    readBy: (doc.readBy || []).map(String),
    createdAt: doc.createdAt,
    editedAt: doc.editedAt || null,
    parentId: doc.parentId ? String(doc.parentId) : null,
    replyToId: doc.replyToId ? String(doc.replyToId) : null,
    mentions: (doc.mentions || []).map(String),
    reactions: (doc.reactions || []).map((r) => ({ userId: String(r.userId), emoji: r.emoji })),
    tag: doc.tag || null,
    pinned: !!doc.pinned,
    seenCount: doc.seenCount || 0,
    deleted: isDeleted,
  };
};

const sanitizeImage = (v) => {
  const s = String(v || '').trim();
  if (!s) return '';
  // Chỉ chấp nhận URL http(s) — mọi ảnh phải được upload lên Cloudinary trước.
  // Base64 dataURL bị chặn để tránh lưu ảnh vào MongoDB.
  if (/^https?:\/\//.test(s)) return s;
  return '';
};
const sanitizeIcon = (v) => String(v || '').trim().slice(0, 8);
const sanitizeGiftId = (v) => String(v || '').trim().slice(0, 60);
const sanitizeAttachments = (arr) => {
  if (!Array.isArray(arr)) return [];
  const allowedType = new Set(['image', 'gif', 'video', 'gift']);
  return arr
    .slice(0, 6)
    .map((a) => {
      if (!a || typeof a !== 'object') return null;
      const url = String(a.url || '').trim();
      if (!/^https?:\/\//.test(url)) return null;
      return {
        url: url.slice(0, 2048),
        publicId: String(a.publicId || '').slice(0, 300),
        bucketId: a.bucketId || null,
        bucketIndex: Number(a.bucketIndex) || 0,
        type: allowedType.has(a.type) ? a.type : 'image',
        width: Number(a.width) || 0,
        height: Number(a.height) || 0,
        bytes: Number(a.bytes) || 0,
      };
    })
    .filter(Boolean);
};
const sanitizeTag = (v) => {
  const allow = ['info', 'urgent', 'maintenance', 'update', 'promotion'];
  return allow.includes(v) ? v : null;
};

const emitMessage = (msg, extra = {}) => {
  const payload = { message: shape(msg), ...extra };
  if (msg.channel === 'broadcast') broadcast('message:new', payload);
  else if (msg.channel === 'group') broadcast('message:new', payload);
  else {
    if (msg.threadUserId) toUser(msg.threadUserId, 'message:new', payload);
    const io = getIO();
    if (io) io.to('role:admin').emit('message:new', payload);
  }
};

const audit = (req, action, details, targetId) => {
  try {
    AuditLog.create({
      userId: req.user?._id, action, targetType: 'message',
      targetId, details, ipAddress: req.ip,
    }).catch(() => {});
  } catch (_) { /* silent */ }
};

// ==================== BROADCAST — FEED ====================
exports.listBroadcast = async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const before = req.query.before ? new Date(req.query.before) : null;
    const q = { channel: 'broadcast', parentId: null, deleted: { $ne: true } };
    if (before && !isNaN(before)) q.createdAt = { $lt: before };
    // Ghim luôn ở trên cùng, sau đó theo thời gian
    const items = await Message.find(q)
      .sort({ pinned: -1, createdAt: -1 })
      .limit(limit)
      .populate(populateOpts);
    const ids = items.map((x) => x._id);
    const counts = await Message.aggregate([
      { $match: { channel: 'broadcast', parentId: { $in: ids }, deleted: { $ne: true } } },
      { $group: { _id: '$parentId', c: { $sum: 1 } } },
    ]);
    const cMap = new Map(counts.map((r) => [String(r._id), r.c]));
    const shaped = items.map((m) => {
      const s = shape(m);
      s.commentCount = cMap.get(s._id) || 0;
      return s;
    });
    res.json({ success: true, items: shaped });
  } catch (e) { next(e); }
};

exports.postBroadcast = async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Chỉ admin mới được đăng bài lên Bảng tin chung' });
    }
    if (!rateLimitOk(req.user._id)) return res.status(429).json({ success: false, message: 'Bạn đăng quá nhanh, vui lòng chờ' });
    const body = String(req.body?.body || '').trim();
    const imageUrl = sanitizeImage(req.body?.imageUrl);
    const images = sanitizeImages(req.body?.images);
    const iconEmoji = sanitizeIcon(req.body?.iconEmoji);
    const attachments = sanitizeAttachments(req.body?.attachments);
    const giftId = sanitizeGiftId(req.body?.giftId);
    const tag = sanitizeTag(req.body?.tag);
    const pinned = !!req.body?.pinned;
    if (!body && !imageUrl && !iconEmoji && !images.length && !attachments.length && !giftId) {
      return res.status(400).json({ success: false, message: 'Nội dung trống' });
    }
    const bad = findBannedWord(body);
    if (bad) return res.status(400).json({ success: false, message: `Nội dung chứa từ bị cấm: "${bad}"` });

    const doc = {
      channel: 'broadcast', parentId: null, threadUserId: null,
      fromUserId: req.user._id, fromRole: 'admin',
      fromName: req.user.displayName || req.user.email,
      body, imageUrl, images, attachments, giftId, iconEmoji, tag, pinned,
      kind: 'user', readBy: [req.user._id],
    };
    doc.expiresAt = computeExpiresAt({ channel: 'broadcast', pinned, kind: 'user' });
    const msg = await Message.create(doc);
    const populated = await msg.populate(populateOpts);
    audit(req, 'POST_BROADCAST', `Đăng bài Bảng tin${tag ? ' (' + tag + ')' : ''}${pinned ? ' [ghim]' : ''}: "${body.slice(0, 80)}"`, msg._id);
    emitMessage(populated);
    res.json({ success: true, message: { ...shape(populated), commentCount: 0 } });
  } catch (e) { next(e); }
};

exports.editBroadcast = async (req, res, next) => {
  try {
    const id = req.params.id;
    const m = await Message.findById(id);
    if (!m || m.deleted) return res.status(404).json({ success: false, message: 'Không tìm thấy' });
    const isOwner = String(m.fromUserId || '') === String(req.user._id);
    const isAdmin = req.user.role === 'admin';
    // Bài đăng gốc (parentId=null) trên Bảng tin: CHỈ admin mới được sửa.
    // Bình luận: chủ sở hữu hoặc admin.
    const isTopLevelPost = m.channel === 'broadcast' && m.parentId == null;
    if (isTopLevelPost) {
      if (!isAdmin) return res.status(403).json({ success: false, message: 'Chỉ admin mới được sửa bài đăng' });
    } else if (!isOwner && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Không có quyền' });
    }
    if (typeof req.body?.body === 'string') {
      const body = req.body.body.trim();
      const bad = findBannedWord(body);
      if (bad) return res.status(400).json({ success: false, message: `Nội dung chứa từ bị cấm: "${bad}"` });
      m.body = body.slice(0, 6000);
    }
    if (isAdmin && m.parentId == null) {
      if ('tag' in req.body) m.tag = sanitizeTag(req.body.tag);
      if ('pinned' in req.body) m.pinned = !!req.body.pinned;
    }
    if (Array.isArray(req.body?.images)) m.images = sanitizeImages(req.body.images);
    // Cho phép sửa cả media giống lúc đăng mới (chỉ áp dụng cho bài đăng gốc)
    if (isTopLevelPost) {
      if ('imageUrl' in req.body) m.imageUrl = sanitizeImage(req.body.imageUrl);
      if ('iconEmoji' in req.body) m.iconEmoji = sanitizeIcon(req.body.iconEmoji);
      if ('giftId' in req.body) m.giftId = sanitizeGiftId(req.body.giftId);
      if (Array.isArray(req.body?.attachments)) m.attachments = sanitizeAttachments(req.body.attachments);
    }
    m.editedAt = new Date();
    m.expiresAt = computeExpiresAt({ channel: m.channel, pinned: m.pinned, kind: m.kind });
    await m.save();
    const populated = await m.populate(populateOpts);
    audit(req, 'EDIT_MESSAGE', `Sửa ${m.parentId ? 'bình luận' : 'bài đăng'}`, m._id);
    broadcast('post:update', { postId: String(m.parentId || m._id), patch: shape(populated) });
    res.json({ success: true, message: shape(populated) });
  } catch (e) { next(e); }
};

exports.deleteBroadcast = async (req, res, next) => {
  try {
    const id = req.params.id;
    const m = await Message.findById(id);
    if (!m || m.deleted) return res.status(404).json({ success: false, message: 'Không tìm thấy' });
    const isOwner = String(m.fromUserId || '') === String(req.user._id);
    const isAdmin = req.user.role === 'admin';
    // Bài đăng gốc trên Bảng tin: CHỈ admin mới được xoá.
    // Bình luận: chủ sở hữu hoặc admin.
    const isTopLevelPost = m.channel === 'broadcast' && m.parentId == null;
    if (isTopLevelPost) {
      if (!isAdmin) return res.status(403).json({ success: false, message: 'Chỉ admin mới được xoá bài đăng' });
    } else if (!isOwner && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Không có quyền xoá' });
    }
    m.deleted = true;
    m.deletedAt = new Date();
    m.deletedBy = req.user._id;
    // Xoá nội dung để giảm phình DB — TTL sẽ hard-delete document sau 30 ngày
    m.body = '';
    m.imageUrl = '';
    m.images = [];
    m.expiresAt = computeExpiresAt({ channel: m.channel, pinned: false, kind: m.kind, deleted: true });
    await m.save();
    audit(req, 'DELETE_MESSAGE', `Xoá ${m.parentId ? 'bình luận' : 'bài đăng'}`, m._id);
    if (m.channel === 'broadcast') {
      if (m.parentId) {
        broadcast('comment:delete', { postId: String(m.parentId), commentId: String(m._id) });
      } else {
        broadcast('post:delete', { postId: String(m._id) });
      }
    }
    res.json({ success: true });
  } catch (e) { next(e); }
};

exports.pinBroadcast = async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ success: false, message: 'Chỉ admin' });
    const m = await Message.findById(req.params.id);
    if (!m || m.deleted || m.parentId) return res.status(404).json({ success: false, message: 'Không tìm thấy bài đăng' });
    m.pinned = !m.pinned;
    m.expiresAt = computeExpiresAt({ channel: m.channel, pinned: m.pinned, kind: m.kind });
    await m.save();
    audit(req, m.pinned ? 'PIN_POST' : 'UNPIN_POST', `${m.pinned ? 'Ghim' : 'Bỏ ghim'} bài đăng`, m._id);
    broadcast('post:update', { postId: String(m._id), patch: { pinned: m.pinned } });
    res.json({ success: true, pinned: m.pinned });
  } catch (e) { next(e); }
};

exports.markSeenBroadcast = async (req, res, next) => {
  try {
    const m = await Message.findById(req.params.id).select('seenBy seenCount');
    if (!m) return res.status(404).json({ success: false, message: 'Không tìm thấy' });
    const uid = req.user._id;
    // Chỉ giữ tối đa 200 seenBy để tránh phình. Vượt → chỉ tăng seenCount.
    const already = (m.seenBy || []).some((x) => String(x) === String(uid));
    if (!already) {
      if ((m.seenBy || []).length < 200) m.seenBy.push(uid);
      m.seenCount = (m.seenCount || 0) + 1;
      await m.save();
      broadcast('post:update', { postId: String(m._id), patch: { seenCount: m.seenCount } });
    }
    res.json({ success: true, seenCount: m.seenCount });
  } catch (e) { next(e); }
};

exports.listComments = async (req, res, next) => {
  try {
    const postId = req.params.postId;
    const post = await Message.findOne({ _id: postId, channel: 'broadcast', parentId: null }).select('_id');
    if (!post) return res.status(404).json({ success: false, message: 'Không tìm thấy bài đăng' });
    const items = await Message.find({ channel: 'broadcast', parentId: postId, deleted: { $ne: true } })
      .sort({ createdAt: 1 }).limit(500).populate(populateOpts);
    res.json({ success: true, items: items.map(shape) });
  } catch (e) { next(e); }
};

exports.postComment = async (req, res, next) => {
  try {
    const postId = req.params.postId;
    const post = await Message.findOne({ _id: postId, channel: 'broadcast', parentId: null }).select('_id');
    if (!post) return res.status(404).json({ success: false, message: 'Không tìm thấy bài đăng' });
    if (!rateLimitOk(req.user._id)) return res.status(429).json({ success: false, message: 'Bạn gõ quá nhanh, chờ chút nhé' });
    const body = String(req.body?.body || '').trim();
    const replyToId = req.body?.replyToId || null;
    const mentions = Array.isArray(req.body?.mentions) ? req.body.mentions.slice(0, 20) : [];
    if (!body) return res.status(400).json({ success: false, message: 'Nội dung trống' });
    const bad = findBannedWord(body);
    if (bad) return res.status(400).json({ success: false, message: `Nội dung chứa từ bị cấm: "${bad}"` });
    const msg = await Message.create({
      channel: 'broadcast', parentId: postId, replyToId, mentions,
      threadUserId: null,
      fromUserId: req.user._id,
      fromRole: req.user.role === 'admin' ? 'admin' : 'user',
      fromName: req.user.displayName || req.user.email,
      body, kind: 'user', readBy: [req.user._id],
      expiresAt: computeExpiresAt({ channel: 'broadcast', pinned: false, kind: 'user' }),
    });
    const populated = await msg.populate(populateOpts);
    broadcast('comment:new', { postId: String(postId), comment: shape(populated) });
    res.json({ success: true, comment: shape(populated) });
  } catch (e) { next(e); }
};

exports.toggleReaction = async (req, res, next) => {
  try {
    const id = req.params.id;
    const emoji = sanitizeIcon(req.body?.emoji) || '👍';
    const m = await Message.findById(id);
    if (!m || m.deleted) return res.status(404).json({ success: false, message: 'Không tìm thấy' });
    const uid = String(req.user._id);
    const idx = m.reactions.findIndex((r) => String(r.userId) === uid);
    if (idx >= 0) {
      if (m.reactions[idx].emoji === emoji) m.reactions.splice(idx, 1);
      else m.reactions[idx].emoji = emoji;
    } else m.reactions.push({ userId: req.user._id, emoji });
    await m.save();
    const reactions = m.reactions.map((r) => ({ userId: String(r.userId), emoji: r.emoji }));
    if (m.channel === 'broadcast') {
      broadcast('reaction:update', { id: String(m._id), postId: String(m.parentId || m._id), reactions });
    }
    res.json({ success: true, reactions });
  } catch (e) { next(e); }
};

// Search bài đăng + bình luận (chỉ trong broadcast)
exports.searchBroadcast = async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    if (!q) return res.json({ success: true, items: [] });
    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const items = await Message.find({
      channel: 'broadcast', deleted: { $ne: true }, body: regex,
    }).sort({ createdAt: -1 }).limit(50).populate(populateOpts);
    res.json({ success: true, items: items.map(shape) });
  } catch (e) { next(e); }
};

// ==================== DIRECT ====================
exports.listDirectThreads = async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Chỉ admin mới xem được danh sách hội thoại' });
    }
    const agg = await Message.aggregate([
      { $match: { channel: 'direct', threadUserId: { $ne: null }, deleted: { $ne: true } } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$threadUserId',
          lastMessage: { $first: '$$ROOT' },
          unread: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $ne: ['$fromRole', 'admin'] },
                    { $ne: ['$kind', 'system'] },
                    { $not: [{ $in: [req.user._id, { $ifNull: ['$readBy', []] }] }] },
                  ],
                }, 1, 0,
              ],
            },
          },
        },
      },
      { $sort: { 'lastMessage.createdAt': -1 } },
      { $limit: 500 },
    ]);
    const userIds = agg.map((r) => r._id);
    const users = await User.find({ _id: { $in: userIds } })
      .select('displayName email avatar role isActive warnCount bannedUntil');
    const uMap = new Map(users.map((u) => [String(u._id), u]));
    const items = agg.map((r) => ({
      userId: String(r._id),
      user: uMap.get(String(r._id)) || null,
      unread: r.unread,
      lastMessage: shape(r.lastMessage),
    }));
    res.json({ success: true, items });
  } catch (e) { next(e); }
};

exports.listDirect = async (req, res, next) => {
  try {
    const isAdmin = req.user.role === 'admin';
    const targetId = isAdmin ? (req.query.userId || req.params.userId) : String(req.user._id);
    if (!targetId) return res.status(400).json({ success: false, message: 'Thiếu userId' });
    const limit = Math.min(Number(req.query.limit) || 100, 300);
    const items = await Message.find({ channel: 'direct', threadUserId: targetId, deleted: { $ne: true } })
      .sort({ createdAt: -1 }).limit(limit).populate(populateOpts);
    res.json({ success: true, items: items.reverse().map(shape), threadUserId: String(targetId) });
  } catch (e) { next(e); }
};

exports.postDirect = async (req, res, next) => {
  try {
    if (!rateLimitOk(req.user._id)) return res.status(429).json({ success: false, message: 'Bạn gửi quá nhanh, chờ chút nhé' });
    const body = String(req.body?.body || '').trim();
    const imageUrl = sanitizeImage(req.body?.imageUrl);
    const images = sanitizeImages(req.body?.images);
    const iconEmoji = sanitizeIcon(req.body?.iconEmoji);
    const attachments = sanitizeAttachments(req.body?.attachments);
    const giftId = sanitizeGiftId(req.body?.giftId);
    if (!body && !imageUrl && !iconEmoji && !images.length && !attachments.length && !giftId) return res.status(400).json({ success: false, message: 'Nội dung trống' });
    const bad = findBannedWord(body);
    if (bad) return res.status(400).json({ success: false, message: `Nội dung chứa từ bị cấm: "${bad}"` });
    const isAdmin = req.user.role === 'admin';
    let threadUserId;
    if (isAdmin) {
      threadUserId = String(req.body?.toUserId || '').trim();
      if (!threadUserId) return res.status(400).json({ success: false, message: 'Thiếu toUserId' });
      const u = await User.findById(threadUserId).select('_id');
      if (!u) return res.status(400).json({ success: false, message: 'User không tồn tại' });
    } else {
      threadUserId = String(req.user._id);
    }
    const msg = await Message.create({
      channel: 'direct', threadUserId,
      fromUserId: req.user._id, fromRole: isAdmin ? 'admin' : 'user',
      fromName: req.user.displayName || req.user.email,
      body, imageUrl, images, attachments, giftId, iconEmoji,
      kind: 'user', readBy: [req.user._id],
      expiresAt: computeExpiresAt({ channel: 'direct', pinned: false, kind: 'user' }),
    });
    const populated = await msg.populate(populateOpts);
    emitMessage(populated);
    res.json({ success: true, message: shape(populated) });
  } catch (e) { next(e); }
};

exports.markRead = async (req, res, next) => {
  try {
    const { channel, threadUserId } = req.body || {};
    if (!['broadcast', 'direct'].includes(channel)) return res.status(400).json({ success: false, message: 'channel không hợp lệ' });
    const q = { channel, readBy: { $ne: req.user._id } };
    if (channel === 'direct') {
      const target = req.user.role === 'admin' ? threadUserId : String(req.user._id);
      if (!target) return res.status(400).json({ success: false, message: 'Thiếu threadUserId' });
      q.threadUserId = target;
    }
    await Message.updateMany(q, { $addToSet: { readBy: req.user._id } });
    // Emit read receipt cho phía đối phương
    if (channel === 'direct') {
      const other = req.user.role === 'admin' ? threadUserId : null;
      broadcast('read:receipt', {
        channel, threadUserId: q.threadUserId, readerId: String(req.user._id), readerRole: req.user.role, at: new Date(),
      });
      if (other) toUser(other, 'read:receipt', { channel, threadUserId: q.threadUserId, readerId: String(req.user._id), readerRole: 'admin', at: new Date() });
    }
    res.json({ success: true });
  } catch (e) { next(e); }
};

exports.unreadCount = async (req, res, next) => {
  try {
    const isAdmin = req.user.role === 'admin';
    const bc = await Message.countDocuments({
      channel: 'broadcast', parentId: null, deleted: { $ne: true },
      readBy: { $ne: req.user._id }, fromUserId: { $ne: req.user._id },
    });
    let direct = 0;
    if (isAdmin) {
      direct = await Message.countDocuments({
        channel: 'direct', kind: { $ne: 'system' }, fromRole: { $ne: 'admin' },
        deleted: { $ne: true }, readBy: { $ne: req.user._id },
      });
    } else {
      direct = await Message.countDocuments({
        channel: 'direct', threadUserId: req.user._id,
        deleted: { $ne: true }, readBy: { $ne: req.user._id }, fromUserId: { $ne: req.user._id },
      });
    }
    res.json({ success: true, broadcast: bc, direct });
  } catch (e) { next(e); }
};

exports.postSystemDirect = async function postSystemDirect(userId, text, meta = {}) {
  if (!userId || !text) return null;
  try {
    const msg = await Message.create({
      channel: 'direct', threadUserId: userId,
      fromUserId: null, fromRole: 'system', fromName: 'Hệ thống',
      body: String(text).slice(0, 4000),
      kind: 'system', systemMeta: meta, readBy: [],
      expiresAt: computeExpiresAt({ channel: 'direct', pinned: false, kind: 'system' }),
    });
    emitMessage(msg);
    return msg;
  } catch (e) {
    console.warn('[messages] postSystemDirect failed:', e.message);
    return null;
  }
};

// ==================== WARN / BAN ==================== (giữ nguyên hành vi cũ + audit)
const BAN_AFTER_WARNS = 5;
const BAN_DAYS_AFTER_WARNS = 2;

exports.warnUser = async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ success: false, message: 'Chỉ admin' });
    const target = await User.findById(req.params.userId);
    if (!target) return res.status(404).json({ success: false, message: 'Không tìm thấy user' });
    if (String(target._id) === String(req.user._id)) return res.status(400).json({ success: false, message: 'Không thể tự cảnh báo' });
    target.warnCount = (target.warnCount || 0) + 1;
    const reason = String(req.body?.reason || '').trim().slice(0, 500);
    const n = target.warnCount;
    let text = `⚠️ Cảnh báo phát ngôn lần ${n}/${BAN_AFTER_WARNS}. Vui lòng giữ chuẩn mực khi trò chuyện.${reason ? `\nLý do: ${reason}` : ''}\nNếu tích lũy đủ ${BAN_AFTER_WARNS} lần, tài khoản sẽ bị khoá ${BAN_DAYS_AFTER_WARNS} ngày.`;
    let banned = false;
    if (n >= BAN_AFTER_WARNS) {
      target.bannedUntil = new Date(Date.now() + BAN_DAYS_AFTER_WARNS * 24 * 60 * 60 * 1000);
      target.bannedReason = `Tích lũy ${BAN_AFTER_WARNS} cảnh báo phát ngôn`;
      target.warnCount = 0;
      banned = true;
      text = `🚫 Tài khoản đã bị khoá tạm thời ${BAN_DAYS_AFTER_WARNS} ngày do tích lũy đủ ${BAN_AFTER_WARNS} cảnh báo phát ngôn.`;
    }
    await target.save();
    await exports.postSystemDirect(target._id, text, { type: 'warn', warnCount: n, banned });
    audit(req, banned ? 'AUTO_BAN_AFTER_WARN' : 'WARN_USER', `${banned ? 'Ban tự động ' + BAN_DAYS_AFTER_WARNS + ' ngày' : 'Cảnh báo lần ' + n + '/' + BAN_AFTER_WARNS} — ${target.email}${reason ? ' — ' + reason : ''}`, target._id);
    res.json({ success: true, warnCount: target.warnCount, bannedUntil: target.bannedUntil, banned });
  } catch (e) { next(e); }
};

exports.banUser = async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ success: false, message: 'Chỉ admin' });
    const target = await User.findById(req.params.userId);
    if (!target) return res.status(404).json({ success: false, message: 'Không tìm thấy user' });
    if (String(target._id) === String(req.user._id)) return res.status(400).json({ success: false, message: 'Không thể tự ban' });
    const amount = Math.max(1, Math.min(10000, Number(req.body?.amount) || 0));
    const unit = String(req.body?.unit || 'minutes');
    const reason = String(req.body?.reason || '').trim().slice(0, 500);
    const unitMap = { minutes: 60_000, hours: 3_600_000, days: 86_400_000 };
    if (!unitMap[unit]) return res.status(400).json({ success: false, message: 'unit không hợp lệ' });
    target.bannedUntil = new Date(Date.now() + amount * unitMap[unit]);
    target.bannedReason = reason || 'Admin ban tạm thời';
    await target.save();
    const unitLabel = { minutes: 'phút', hours: 'giờ', days: 'ngày' }[unit];
    await exports.postSystemDirect(
      target._id,
      `🚫 Tài khoản của bạn đã bị khoá tạm thời ${amount} ${unitLabel}${reason ? `. Lý do: ${reason}` : ''}.`,
      { type: 'ban', amount, unit }
    );
    audit(req, 'BAN_USER', `Ban ${amount} ${unitLabel} — ${target.email}${reason ? ' — ' + reason : ''}`, target._id);
    res.json({ success: true, bannedUntil: target.bannedUntil });
  } catch (e) { next(e); }
};

exports.unbanUser = async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ success: false, message: 'Chỉ admin' });
    const target = await User.findById(req.params.userId);
    if (!target) return res.status(404).json({ success: false, message: 'Không tìm thấy user' });
    target.bannedUntil = null; target.bannedReason = '';
    await target.save();
    await exports.postSystemDirect(target._id, '✅ Bạn đã được gỡ khoá tạm thời. Vui lòng giữ chuẩn mực trong giao tiếp.', { type: 'unban' });
    audit(req, 'UNBAN_USER', `Gỡ ban — ${target.email}`, target._id);
    res.json({ success: true });
  } catch (e) { next(e); }
};

exports.getModStatus = async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ success: false, message: 'Chỉ admin' });
    const u = await User.findById(req.params.userId).select('warnCount bannedUntil bannedReason');
    if (!u) return res.status(404).json({ success: false, message: 'Không tìm thấy user' });
    res.json({
      success: true, warnCount: u.warnCount || 0,
      bannedUntil: u.bannedUntil, bannedReason: u.bannedReason || '',
    });
  } catch (e) { next(e); }
};

// ==================== GROUP CHAT (users nhắn tin với nhau) ====================
// Kiểm duyệt CHẶT: chặn chia sẻ tài khoản, email, SĐT, số thẻ, chửi bậy,
// và các mánh lách như chấm/gạch/khoảng trắng/leet-speak.
// Vi phạm sẽ tự tăng warnCount và có thể auto-ban khi tích luỹ đủ.

const GROUP_BAN_AFTER_WARNS = 5;
const GROUP_BAN_DAYS = 2;

exports.listGroup = async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 100, 300);
    const before = req.query.before ? new Date(req.query.before) : null;
    const q = { channel: 'group', deleted: { $ne: true } };
    if (before && !isNaN(before)) q.createdAt = { $lt: before };
    const items = await Message.find(q)
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate(populateOpts);
    res.json({ success: true, items: items.reverse().map(shape) });
  } catch (e) { next(e); }
};

exports.postGroup = async (req, res, next) => {
  try {
    // Ban check
    if (req.user.bannedUntil && new Date(req.user.bannedUntil) > new Date()) {
      return res.status(403).json({
        success: false,
        message: `Tài khoản bạn đang bị khoá đến ${new Date(req.user.bannedUntil).toLocaleString()}. Không thể gửi tin nhóm.`,
      });
    }
    if (!rateLimitOk(req.user._id)) {
      return res.status(429).json({ success: false, message: 'Bạn gửi quá nhanh, chờ chút nhé' });
    }
    const body = String(req.body?.body || '').trim();
    const imageUrl = sanitizeImage(req.body?.imageUrl);
    const images = sanitizeImages(req.body?.images);
    const iconEmoji = sanitizeIcon(req.body?.iconEmoji);
    const attachments = sanitizeAttachments(req.body?.attachments);
    const giftId = sanitizeGiftId(req.body?.giftId);
    if (!body && !imageUrl && !iconEmoji && !images.length && !attachments.length && !giftId) {
      return res.status(400).json({ success: false, message: 'Nội dung trống' });
    }

    // 1) Bộ lọc từ cấm dùng chung (BANNED_WORDS env)
    const bad = findBannedWord(body);
    if (bad) return res.status(400).json({ success: false, message: `Nội dung chứa từ bị cấm: "${bad}"` });

    // 2) Bộ lọc CHẶT dành riêng cho group: account/profanity/evasion
    const viol = detectGroupViolation(body);
    if (viol) {
      // Tự tăng cảnh báo (như warnUser) — không cần admin
      try {
        const u = await User.findById(req.user._id);
        if (u && u.role !== 'admin') {
          u.warnCount = (u.warnCount || 0) + 1;
          let sysMsg = `⚠️ Tin nhắn của bạn đã bị chặn: ${viol.reason}\nCảnh báo tự động ${u.warnCount}/${GROUP_BAN_AFTER_WARNS}.`;
          let banned = false;
          if (u.warnCount >= GROUP_BAN_AFTER_WARNS) {
            u.bannedUntil = new Date(Date.now() + GROUP_BAN_DAYS * 24 * 60 * 60 * 1000);
            u.bannedReason = `Tích luỹ ${GROUP_BAN_AFTER_WARNS} cảnh báo tự động khi chat nhóm`;
            u.warnCount = 0;
            banned = true;
            sysMsg = `🚫 Tài khoản đã bị khoá tạm thời ${GROUP_BAN_DAYS} ngày do vi phạm lặp lại trong nhóm chung.`;
          }
          await u.save();
          exports.postSystemDirect(u._id, sysMsg, { type: 'group-auto-warn', code: viol.code, banned }).catch(() => {});
          audit(req, banned ? 'GROUP_AUTO_BAN' : 'GROUP_AUTO_WARN', `${viol.code} — ${viol.reason} — "${body.slice(0, 80)}"`);
        }
      } catch (_) { /* silent */ }
      return res.status(400).json({
        success: false,
        code: viol.code,
        message: `❌ Quản trị viên đã chặn nội dung này: ${viol.reason}`,
      });
    }

    const msg = await Message.create({
      channel: 'group', threadUserId: null, parentId: null,
      fromUserId: req.user._id,
      fromRole: req.user.role === 'admin' ? 'admin' : 'user',
      fromName: req.user.displayName || req.user.email,
      body, imageUrl, images, attachments, giftId, iconEmoji,
      kind: 'user', readBy: [req.user._id],
      expiresAt: computeExpiresAt({ channel: 'direct', pinned: false, kind: 'user' }),
    });
    const populated = await msg.populate(populateOpts);
    emitMessage(populated);
    res.json({ success: true, message: shape(populated) });
  } catch (e) { next(e); }
};

exports.deleteGroup = async (req, res, next) => {
  try {
    const m = await Message.findById(req.params.id);
    if (!m || m.deleted || m.channel !== 'group') {
      return res.status(404).json({ success: false, message: 'Không tìm thấy' });
    }
    const isOwner = String(m.fromUserId || '') === String(req.user._id);
    const isAdmin = req.user.role === 'admin';
    if (!isOwner && !isAdmin) return res.status(403).json({ success: false, message: 'Không có quyền xoá' });
    m.deleted = true;
    m.deletedAt = new Date();
    m.deletedBy = req.user._id;
    m.body = ''; m.imageUrl = ''; m.images = [];
    m.expiresAt = computeExpiresAt({ channel: 'group', pinned: false, kind: m.kind, deleted: true });
    await m.save();
    audit(req, 'DELETE_GROUP_MESSAGE', 'Xoá tin nhóm', m._id);
    broadcast('group:delete', { id: String(m._id) });
    res.json({ success: true });
  } catch (e) { next(e); }
};

