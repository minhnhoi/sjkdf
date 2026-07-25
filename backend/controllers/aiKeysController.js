/**
 * aiKeysController — CRUD khoá API AI của user + kiểm tra quota + cấu hình
 * provider cho Bee. Failover thực sự nằm ở beeController (pickKeyChain/callAI).
 */
const AiKey = require('../models/AiKey');
const AiConfig = require('../models/AiConfig');

const PROVIDERS = {
  gpt: {
    label: 'OpenAI (GPT)',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
  },
  gemini: {
    label: 'Google Gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
  },
  lovable: {
    label: 'Lovable AI Gateway',
    defaultBaseUrl: 'https://ai.gateway.lovable.dev/v1',
    defaultModel: 'openai/gpt-5.5',
  },
  openrouter: {
    label: 'OpenRouter',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
  },
  anthropic: {
    label: 'Anthropic Claude',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-3-5-sonnet-latest',
  },
  custom: {
    label: 'Custom (OpenAI-compatible)',
    defaultBaseUrl: '',
    defaultModel: '',
  },
};

exports.PROVIDERS = PROVIDERS;

exports.listProviders = (_req, res) => {
  res.json({
    providers: Object.entries(PROVIDERS).map(([id, p]) => ({ id, ...p })),
  });
};

// ---- LIST ----
exports.list = async (req, res) => {
  const items = await AiKey.find({ userId: req.user._id }).sort({ provider: 1, order: 1, createdAt: 1 });
  const config = await AiConfig.findOne({ userId: req.user._id });
  res.json({
    items: items.map((k) => k.toClientJSON()),
    config: {
      activeProvider: config?.activeProvider || 'lovable',
      providerModel: config?.providerModel || '',
      autoFailover: config?.autoFailover !== false,
    },
  });
};

// ---- CREATE ----
exports.create = async (req, res) => {
  const { provider, label, key, model = '', baseUrl = '', enabled = true } = req.body || {};
  if (!provider || !PROVIDERS[provider]) return res.status(400).json({ message: 'Provider không hợp lệ' });
  if (!key || String(key).trim().length < 6) return res.status(400).json({ message: 'API key không hợp lệ' });
  if (!label || !String(label).trim()) return res.status(400).json({ message: 'Vui lòng đặt nhãn cho key' });

  const count = await AiKey.countDocuments({ userId: req.user._id, provider });
  const doc = new AiKey({
    userId: req.user._id,
    provider,
    label: String(label).trim(),
    model: String(model || '').trim(),
    baseUrl: String(baseUrl || '').trim(),
    enabled: !!enabled,
    order: count,
  });
  doc.setKey(String(key).trim());
  await doc.save();
  res.status(201).json({ item: doc.toClientJSON() });
};

// ---- UPDATE (label / enabled / model / baseUrl / order / key) ----
exports.update = async (req, res) => {
  const doc = await AiKey.findOne({ _id: req.params.id, userId: req.user._id });
  if (!doc) return res.status(404).json({ message: 'Không tìm thấy key' });

  const { label, enabled, model, baseUrl, order, key } = req.body || {};
  if (typeof label === 'string' && label.trim()) doc.label = label.trim();
  if (typeof enabled === 'boolean') doc.enabled = enabled;
  if (typeof model === 'string') doc.model = model.trim();
  if (typeof baseUrl === 'string') doc.baseUrl = baseUrl.trim();
  if (typeof order === 'number') doc.order = order;
  if (typeof key === 'string' && key.trim().length >= 6) {
    doc.setKey(key.trim());
    doc.status = 'unknown';
    doc.statusNote = '';
    doc.cooldownUntil = null;
    doc.failCount = 0;
  }
  await doc.save();
  res.json({ item: doc.toClientJSON() });
};

// ---- DELETE ----
exports.remove = async (req, res) => {
  const doc = await AiKey.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
  if (!doc) return res.status(404).json({ message: 'Không tìm thấy key' });
  res.json({ ok: true });
};

// ---- CONFIG (chọn provider cho Bee) ----
exports.getConfig = async (req, res) => {
  const config = await AiConfig.findOne({ userId: req.user._id });
  res.json({
    config: {
      activeProvider: config?.activeProvider || 'lovable',
      providerModel: config?.providerModel || '',
      autoFailover: config?.autoFailover !== false,
    },
  });
};

exports.updateConfig = async (req, res) => {
  const { activeProvider, providerModel, autoFailover } = req.body || {};
  const update = {};
  if (typeof activeProvider === 'string' && PROVIDERS[activeProvider]) update.activeProvider = activeProvider;
  if (typeof providerModel === 'string') update.providerModel = providerModel.trim();
  if (typeof autoFailover === 'boolean') update.autoFailover = autoFailover;
  const config = await AiConfig.findOneAndUpdate(
    { userId: req.user._id },
    { $set: update, $setOnInsert: { userId: req.user._id } },
    { new: true, upsert: true },
  );
  res.json({
    config: {
      activeProvider: config.activeProvider,
      providerModel: config.providerModel,
      autoFailover: config.autoFailover,
    },
  });
};

// ---- CHECK QUOTA ----
// Trả về { status, note, quota } và cập nhật vào doc.
exports.checkQuota = async (req, res) => {
  const doc = await AiKey.findOne({ _id: req.params.id, userId: req.user._id });
  if (!doc) return res.status(404).json({ message: 'Không tìm thấy key' });
  const result = await probeProvider(doc);
  doc.status = result.status;
  doc.statusNote = result.note || '';
  doc.quotaInfo = result.quota || null;
  doc.lastCheckedAt = new Date();
  if (result.status === 'ok') {
    doc.cooldownUntil = null;
    doc.failCount = 0;
  }
  await doc.save();
  res.json({ item: doc.toClientJSON() });
};

/**
 * probeProvider — gọi 1 endpoint nhẹ để biết key còn dùng được không.
 * Trả về { status: 'ok'|'quota_exceeded'|'invalid'|'error', note, quota }.
 * KHÔNG throw — luôn resolve.
 */
async function probeProvider(doc) {
  const key = doc.getKey();
  if (!key) return { status: 'invalid', note: 'Không giải mã được key.' };
  const providerCfg = PROVIDERS[doc.provider] || PROVIDERS.custom;
  const base = doc.baseUrl || providerCfg.defaultBaseUrl;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    if (doc.provider === 'gemini') {
      const url = `${base.replace(/\/$/, '')}/models?key=${encodeURIComponent(key)}`;
      const r = await fetch(url, { signal: controller.signal });
      const body = await safeJson(r);
      if (r.ok) return { status: 'ok', note: `${(body?.models || []).length} model khả dụng.`, quota: null };
      return classify(r.status, body);
    }
    if (doc.provider === 'anthropic') {
      const url = `${base.replace(/\/$/, '')}/models`;
      const r = await fetch(url, {
        signal: controller.signal,
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      });
      const body = await safeJson(r);
      if (r.ok) return { status: 'ok', note: `${(body?.data || []).length} model khả dụng.`, quota: null };
      return classify(r.status, body);
    }
    // gpt / lovable / openrouter / custom -> OpenAI-compatible: GET /models
    const url = `${base.replace(/\/$/, '')}/models`;
    const r = await fetch(url, {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${key}` },
    });
    const body = await safeJson(r);
    if (r.ok) {
      const count = Array.isArray(body?.data) ? body.data.length : 0;
      // Lovable: có thể đọc thêm header credit nếu backend expose (không bắt buộc).
      const creditHeader = r.headers.get('x-lovable-credits-remaining') || r.headers.get('x-ratelimit-remaining');
      const quota = creditHeader ? { remaining: creditHeader } : null;
      return { status: 'ok', note: `${count} model khả dụng.`, quota };
    }
    return classify(r.status, body);
  } catch (err) {
    return { status: 'error', note: err.name === 'AbortError' ? 'Hết thời gian chờ.' : (err.message || 'Lỗi mạng') };
  } finally {
    clearTimeout(timer);
  }
}
exports.probeProvider = probeProvider;

async function safeJson(r) { try { return await r.json(); } catch { return null; } }
function classify(status, body) {
  const msg = body?.error?.message || body?.message || `HTTP ${status}`;
  if (status === 401 || status === 403) return { status: 'invalid', note: msg };
  if (status === 402 || status === 429 || /quota|insufficient|exceeded|billing/i.test(msg)) {
    return { status: 'quota_exceeded', note: msg };
  }
  return { status: 'error', note: msg };
}
