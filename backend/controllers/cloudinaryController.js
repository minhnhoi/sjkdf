const CloudinaryBucket = require('../models/CloudinaryBucket');
const {
  buildSignedUpload,
  commitUsage,
  destroyResource,
  pingBucketById,
  pingAllBuckets,
  syncBucketFromCloudinary,
} = require('../services/cloudinaryService');

exports.pingOne = async (req, res, next) => {
  try {
    const result = await pingBucketById(req.params.id);
    const item = await CloudinaryBucket.findById(req.params.id);
    res.json({ success: true, result, item: item ? item.toClient() : null });
  } catch (e) { next(e); }
};

exports.pingAll = async (req, res, next) => {
  try {
    await pingAllBuckets();
    const list = await CloudinaryBucket.find({}).sort({ index: 1 });
    res.json({ success: true, items: list.map((b) => b.toClient()) });
  } catch (e) { next(e); }
};

// ============ ADMIN CRUD ============
exports.listBuckets = async (req, res, next) => {
  try {
    const list = await CloudinaryBucket.find({}).sort({ index: 1 });
    res.json({ success: true, items: list.map((b) => b.toClient()) });
  } catch (e) { next(e); }
};

exports.createBucket = async (req, res, next) => {
  try {
    const { index, name, cloudName, apiKey, apiSecret, capacityBytes, enabled, note } = req.body || {};
    if (!index || !name || !cloudName || !apiKey || !apiSecret) {
      return res.status(400).json({ success: false, message: 'Thiếu tham số: index/name/cloudName/apiKey/apiSecret' });
    }
    const bucket = await CloudinaryBucket.create({
      index: Number(index),
      name: String(name).trim(),
      cloudName: String(cloudName).trim(),
      apiKey: String(apiKey).trim(),
      apiSecret: String(apiSecret).trim(),
      capacityBytes: Number(capacityBytes) || 25 * 1024 * 1024 * 1024,
      enabled: enabled !== false,
      note: String(note || '').trim(),
    });
    res.json({ success: true, item: bucket.toClient() });
  } catch (e) {
    if (e && e.code === 11000) return res.status(400).json({ success: false, message: 'STT (index) đã tồn tại' });
    next(e);
  }
};

exports.updateBucket = async (req, res, next) => {
  try {
    const { id } = req.params;
    const upd = {};
    ['name', 'cloudName', 'apiKey', 'apiSecret', 'note'].forEach((k) => {
      if (req.body[k] !== undefined) upd[k] = String(req.body[k]).trim();
    });
    if (req.body.index !== undefined) upd.index = Number(req.body.index);
    if (req.body.capacityBytes !== undefined) upd.capacityBytes = Number(req.body.capacityBytes);
    if (req.body.enabled !== undefined) upd.enabled = !!req.body.enabled;
    const bucket = await CloudinaryBucket.findByIdAndUpdate(id, upd, { new: true });
    if (!bucket) return res.status(404).json({ success: false, message: 'Không tìm thấy kho' });
    res.json({ success: true, item: bucket.toClient() });
  } catch (e) { next(e); }
};

exports.deleteBucket = async (req, res, next) => {
  try {
    await CloudinaryBucket.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (e) { next(e); }
};

exports.resetUsage = async (req, res, next) => {
  try {
    const bucket = await CloudinaryBucket.findByIdAndUpdate(
      req.params.id,
      { usedBytes: 0, fileCount: 0 },
      { new: true }
    );
    if (!bucket) return res.status(404).json({ success: false, message: 'Không tìm thấy kho' });
    res.json({ success: true, item: bucket.toClient() });
  } catch (e) { next(e); }
};

// Đồng bộ SIÊU CHÍNH XÁC dung lượng & số file từ Cloudinary bằng Admin Search API.
// Dùng khi user xoá file trực tiếp trên Cloudinary và muốn hiển thị đúng.
exports.syncFromCloudinary = async (req, res, next) => {
  try {
    const bucket = await syncBucketFromCloudinary(req.params.id);
    if (!bucket) return res.status(404).json({ success: false, message: 'Không tìm thấy kho' });
    res.json({ success: true, item: bucket.toClient() });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ success: false, message: e.message });
    next(e);
  }
};

// ============ UPLOAD FLOW ============
exports.getSignature = async (req, res, next) => {
  try {
    const folder = String(req.body?.folder || 'chat').replace(/[^a-zA-Z0-9_/-]/g, '').slice(0, 60) || 'chat';
    const bytes = Number(req.body?.bytes) || 0;
    const info = await buildSignedUpload({ folder, requiredBytes: bytes });
    res.json({ success: true, ...info });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ success: false, message: e.message });
    next(e);
  }
};

exports.commit = async (req, res, next) => {
  try {
    const { bucketId, bytes } = req.body || {};
    if (!bucketId) return res.status(400).json({ success: false, message: 'Thiếu bucketId' });
    await commitUsage(bucketId, bytes);
    res.json({ success: true });
  } catch (e) { next(e); }
};

exports.destroy = async (req, res, next) => {
  try {
    const { bucketId, publicId } = req.body || {};
    if (!bucketId || !publicId) return res.status(400).json({ success: false, message: 'Thiếu bucketId/publicId' });
    const result = await destroyResource(bucketId, publicId);
    res.json({ success: true, result });
  } catch (e) { next(e); }
};
