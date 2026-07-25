/**
 * webContext.js — cho phép Bee "đọc" bất kỳ URL nào user gửi (hoặc URL Bee
 * quyết định research). Tự strip HTML → text, cache theo TTL để tiết kiệm.
 *
 * KHÔNG dùng thư viện scraper nặng — chỉ fetch + sanitize-html.
 */
const sanitizeHtml = require('sanitize-html');

const CACHE = new Map(); // url -> { ts, text, title }
const TTL_MS = 15 * 60 * 1000; // 15 phút
const MAX_BYTES = 400 * 1024;  // 400KB / trang
const MAX_TEXT = 6000;         // ~6k ký tự / trang gửi vào prompt
const FETCH_TIMEOUT = 12000;
const BLOCKED_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1']);

const URL_REGEX = /\bhttps?:\/\/[^\s<>"'`)]+/gi;

function extractUrls(text) {
  if (!text) return [];
  const matches = String(text).match(URL_REGEX) || [];
  // Bỏ dấu câu cuối
  return Array.from(new Set(matches.map((u) => u.replace(/[.,;:!?)\]]+$/, ''))));
}

function isSafeUrl(u) {
  try {
    const p = new URL(u);
    if (!/^https?:$/.test(p.protocol)) return false;
    if (BLOCKED_HOSTS.has(p.hostname)) return false;
    // Chặn IP private cơ bản
    if (/^10\./.test(p.hostname)) return false;
    if (/^192\.168\./.test(p.hostname)) return false;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(p.hostname)) return false;
    return true;
  } catch { return false; }
}

function htmlToText(html) {
  // Xoá script/style/nav/footer để tập trung nội dung.
  const cleaned = sanitizeHtml(html, {
    allowedTags: ['h1', 'h2', 'h3', 'h4', 'p', 'li', 'ul', 'ol', 'br',
                  'strong', 'em', 'code', 'pre', 'blockquote', 'a', 'title'],
    allowedAttributes: { a: ['href'] },
    exclusiveFilter: (frame) => ['script', 'style', 'noscript', 'nav', 'footer',
                                  'header', 'aside'].includes(frame.tag),
  });
  // Chuyển sang plain text
  const text = cleaned
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h[1-6]|blockquote|pre)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return text;
}

function extractTitle(html) {
  const m = html.match(/<title[^>]*>([^<]{1,200})<\/title>/i);
  return m ? m[1].trim() : '';
}

async function fetchOne(url) {
  const cached = CACHE.get(url);
  if (cached && Date.now() - cached.ts < TTL_MS) return cached;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'BeeAssistant/1.0 (+https://bee.local)',
        'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
      },
    });
    if (!r.ok) return { ts: Date.now(), text: '', title: '', error: `HTTP ${r.status}` };
    const ct = r.headers.get('content-type') || '';
    // Đọc tối đa MAX_BYTES
    const buf = await r.arrayBuffer();
    const bytes = buf.byteLength > MAX_BYTES ? buf.slice(0, MAX_BYTES) : buf;
    const raw = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    let text = ''; let title = '';
    if (/text\/html|application\/xhtml/i.test(ct)) {
      title = extractTitle(raw);
      text = htmlToText(raw);
    } else if (/json/i.test(ct)) {
      text = raw.slice(0, MAX_TEXT);
    } else if (/text\//i.test(ct)) {
      text = raw;
    } else {
      text = '';
    }
    if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT) + '\n…(cắt bớt)';
    const entry = { ts: Date.now(), text, title };
    CACHE.set(url, entry);
    return entry;
  } catch (err) {
    return { ts: Date.now(), text: '', title: '', error: err.name === 'AbortError' ? 'timeout' : (err.message || 'network') };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tự lấy URL từ tin nhắn user gần nhất → fetch tối đa `max` URL → trả về
 * chuỗi context gắn vào system prompt.
 */
async function buildUrlContext(messages, max = 3) {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const urls = extractUrls(lastUser?.content).filter(isSafeUrl).slice(0, max);
  if (urls.length === 0) return '';

  const chunks = await Promise.all(urls.map((u) => fetchOne(u).then((r) => ({ url: u, ...r }))));
  const parts = chunks.map((c) => {
    if (c.error || !c.text) return `# NGUỒN: ${c.url}\n(Không đọc được: ${c.error || 'trống'})`;
    return `# NGUỒN: ${c.url}${c.title ? ` — ${c.title}` : ''}\n${c.text}`;
  });
  return [
    '--- NGỮ CẢNH TỪ URL USER GỬI (Bee đã tự đọc) ---',
    parts.join('\n\n'),
    '--- HẾT NGỮ CẢNH URL ---',
  ].join('\n');
}

module.exports = { buildUrlContext, extractUrls, isSafeUrl, fetchOne };
