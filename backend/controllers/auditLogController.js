const AuditLog = require('../models/AuditLog');
const User = require('../models/User');

// GET /api/audit-logs?user=<id>&action=&targetType=&from=YYYY-MM-DD&to=YYYY-MM-DD
// Pagination: ?page=1&pageSize=20  (pageSize max 200). Set ?all=1 to bypass pagination (max 2000, used for CSV export).
exports.list = async (req, res, next) => {
  try {
    const { user, action, targetType, from, to, q, all } = req.query;

    const filter = {};
    if (user) filter.userId = user;
    if (action) filter.action = action;
    if (targetType) filter.targetType = targetType;
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(from + 'T00:00:00');
      if (to) filter.createdAt.$lte = new Date(to + 'T23:59:59.999');
    }
    if (q && String(q).trim()) {
      const rx = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ details: rx }, { action: rx }, { ipAddress: rx }];
    }

    // Bypass pagination for exports
    if (String(all) === '1') {
      const cap = Math.min(parseInt(req.query.limit || '2000', 10), 2000);
      const logs = await AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .limit(cap)
        .populate('userId', 'email displayName avatar role')
        .lean();
      return res.json({ success: true, logs, total: logs.length, page: 1, pageSize: logs.length, totalPages: 1 });
    }

    const page = Math.max(1, parseInt(req.query.page || '1', 10));
    const pageSize = Math.min(200, Math.max(1, parseInt(req.query.pageSize || '20', 10)));
    const skip = (page - 1) * pageSize;

    const [total, logs] = await Promise.all([
      AuditLog.countDocuments(filter),
      AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(pageSize)
        .populate('userId', 'email displayName avatar role')
        .lean(),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    res.json({ success: true, logs, total, page, pageSize, totalPages });
  } catch (err) { next(err); }
};

// GET /api/audit-logs/actions — list distinct action codes (for the filter dropdown)
exports.distinctActions = async (_req, res, next) => {
  try {
    const actions = await AuditLog.distinct('action');
    res.json({ success: true, actions: actions.sort() });
  } catch (err) { next(err); }
};
