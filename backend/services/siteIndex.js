/**
 * siteIndex.js — Bee tự "học" về chính web app bằng cách crawl nông
 * (BFS 1-2 tầng) từ APP_BASE_URL, cache trong RAM và refresh mỗi 6h.
 *
 * Nếu không có APP_BASE_URL, service này im lặng trả về summary rỗng — Bee
 * vẫn hoạt động bình thường với DEFAULT_SYSTEM_PROMPT.
 */
const sanitizeHtml = require('sanitize-html');

const REFRESH_MS = 6 * 60 * 60 * 1000; // 6h
const MAX_PAGES = 25;
const MAX_DEPTH = 2;
const MAX_TEXT_PER_PAGE = 800;
const FETCH_TIMEOUT = 10000;

const state = {
  base: null,
  ts: 0,
  summary: '',
  pages: [], // [{url, title, snippet}]
  building: null,
};

function stripToText(html) {
  const cleaned = sanitizeHtml(html, {
    allowedTags: ['h1', 'h2', 'h3', 'p', 'li'],
    allowedAttributes: {},
    exclusiveFilter: (f) => ['script', 'style', 'noscript', 'nav', 'footer', 'header', 'aside'].includes(f.tag),
  });
  return cleaned.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
function extractTitle(html) {
  const m = html.match(/<title[^>]*>([^<]{1,200})<\/title>/i);
  return m ? m[1].trim() : '';
}
function extractLinks(html, baseUrl) {
  const out = new Set();
  const re = /href=["']([^"'#]+)["']/gi;
  let m;
  while ((m = re.exec(html))) {
    try {
      const u = new URL(m[1], baseUrl);
      if (u.origin === new URL(baseUrl).origin) {
        u.hash = ''; u.search = '';
        out.add(u.toString());
      }
    } catch { /* skip */ }
  }
  return [...out];
}

async function fetchPage(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'BeeAssistant/1.0 (crawler)', 'Accept': 'text/html' },
    });
    if (!r.ok) return null;
    const html = await r.text();
    return { html };
  } catch { return null; } finally { clearTimeout(timer); }
}

async function crawl(baseUrl) {
  const seen = new Set([baseUrl]);
  const queue = [{ url: baseUrl, depth: 0 }];
  const pages = [];
  while (queue.length && pages.length < MAX_PAGES) {
    const { url, depth } = queue.shift();
    const got = await fetchPage(url);
    if (!got) continue;
    const title = extractTitle(got.html);
    const text = stripToText(got.html).slice(0, MAX_TEXT_PER_PAGE);
    pages.push({ url, title, snippet: text });
    if (depth < MAX_DEPTH) {
      for (const link of extractLinks(got.html, baseUrl)) {
        if (!seen.has(link) && pages.length + queue.length < MAX_PAGES) {
          seen.add(link);
          queue.push({ url: link, depth: depth + 1 });
        }
      }
    }
  }
  return pages;
}

function buildSummary(pages) {
  if (pages.length === 0) return '';
  const lines = pages.map((p, i) => `${i + 1}. [${p.title || p.url}](${p.url}) — ${p.snippet.slice(0, 220)}`);
  return [
    '--- KIẾN THỨC VỀ WEB APP NÀY (Bee đã tự crawl) ---',
    `Base: ${state.base}`,
    `Tổng số trang đã index: ${pages.length}`,
    lines.join('\n'),
    '--- HẾT KIẾN THỨC WEB ---',
  ].join('\n');
}

async function refresh(force = false) {
  const base = process.env.APP_BASE_URL || process.env.PUBLIC_BASE_URL || '';
  if (!base) return '';
  if (!force && state.base === base && Date.now() - state.ts < REFRESH_MS && state.summary) {
    return state.summary;
  }
  if (state.building) return state.building;
  state.base = base;
  state.building = (async () => {
    try {
      const pages = await crawl(base);
      state.pages = pages;
      state.summary = buildSummary(pages);
      state.ts = Date.now();
      return state.summary;
    } catch (e) {
      console.warn('[siteIndex] crawl failed:', e.message);
      return state.summary || '';
    } finally {
      state.building = null;
    }
  })();
  return state.building;
}

async function getSiteSummary() {
  // fire-and-forget refresh — lần đầu chưa có thì đợi tối đa 8s.
  if (!state.summary && (process.env.APP_BASE_URL || process.env.PUBLIC_BASE_URL)) {
    try {
      return await Promise.race([
        refresh(),
        new Promise((res) => setTimeout(() => res(''), 8000)),
      ]);
    } catch { return ''; }
  }
  // đã có cache → dùng ngay, refresh nền nếu quá TTL
  if (Date.now() - state.ts > REFRESH_MS) refresh().catch(() => {});
  return state.summary || '';
}

module.exports = { getSiteSummary, refresh };
