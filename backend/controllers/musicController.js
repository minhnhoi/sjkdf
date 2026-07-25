const MusicState = require('../models/MusicState');

const EMPTY = { tracks: [], categories: [], mode: 'sequential', volume: 0.7, playbackRate: 1, currentId: null };

// GET /api/music/lobby — công khai, ai cũng đọc được.
exports.getLobby = async (_req, res) => {
  const doc = await MusicState.findOne({ scope: 'lobby' }).lean();
  res.json({ success: true, data: doc?.data || EMPTY });
};

// PUT /api/music/lobby — chỉ admin.
exports.saveLobby = async (req, res) => {
  const data = req.body?.data || {};
  const doc = await MusicState.findOneAndUpdate(
    { scope: 'lobby' },
    { $set: { data } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  res.json({ success: true, data: doc.data });
};

// GET /api/music/me — playlist riêng, cần auth.
exports.getMine = async (req, res) => {
  const scope = String(req.user._id);
  const doc = await MusicState.findOne({ scope }).lean();
  res.json({ success: true, data: doc?.data || EMPTY });
};

// PUT /api/music/me — lưu playlist riêng.
exports.saveMine = async (req, res) => {
  const scope = String(req.user._id);
  const data = req.body?.data || {};
  const doc = await MusicState.findOneAndUpdate(
    { scope },
    { $set: { data } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  res.json({ success: true, data: doc.data });
};
