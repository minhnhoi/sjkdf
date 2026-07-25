// Rate-limiter + banned-words filter dùng chung cho messages controller.
// In-memory (per process) – đủ cho single-node; nếu scale nhiều instance
// nên chuyển sang Redis. Không blockquá gắt: chỉ chặn spam trắng trợn.

const WINDOW_MS = 60_000;        // 1 phút
const MAX_PER_WINDOW = 20;       // tối đa 20 message / phút / user
const buckets = new Map();       // userId -> [timestamps]

function rateLimitOk(userId) {
  if (!userId) return true;
  const key = String(userId);
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (arr.length >= MAX_PER_WINDOW) {
    buckets.set(key, arr);
    return false;
  }
  arr.push(now);
  buckets.set(key, arr);
  // dọn bucket rác định kỳ (mỗi 100 request)
  if (buckets.size > 5000 && Math.random() < 0.01) {
    for (const [k, v] of buckets) {
      const kept = v.filter((t) => now - t < WINDOW_MS);
      if (!kept.length) buckets.delete(k); else buckets.set(k, kept);
    }
  }
  return true;
}

// Banned words: mặc định có danh sách chửi thề VN + EN phổ biến; có thể mở rộng
// bằng biến môi trường `BANNED_WORDS` (comma). Bộ lọc chuẩn hoá text để tránh
// bị lách bằng viết hoa/thường, ký tự lạ (l ↔ i, 0 ↔ o, @ ↔ a, ...) hay lặp
// ký tự (fuuuck, ssshit) hay chèn dấu cách/dấu chấm giữa các chữ (s h i t).

// Danh sách mặc định — nhóm chửi thề, xúc phạm phổ biến. Chuẩn hoá về dạng
// alnum không dấu; các biến thể unicode/leet sẽ khớp sau khi chuẩn hoá.
const DEFAULT_BANNED = [
  // Vietnamese
  'dm', 'dmm', 'đm', 'đmm', 'dcm', 'đcm', 'vcl', 'vl', 'cc', 'cl',
  'lon', 'lồn', 'cak', 'cac', 'cặc', 'buoi', 'buồi', 'dit', 'địt',
  'deo', 'đéo', 'du ma', 'đụ má', 'đụ mẹ', 'do ngu', 'ngu si',
  'suc vat', 'súc vật', 'cho chet', 'chó chết', 'oc cho', 'óc chó',
  'con di', 'con đĩ', 'con diem', 'con điếm', 'thang cho', 'thằng chó',
  'cave', 'ca ve', 'đi chết', 'di chet', 'me may', 'mẹ mày',
  'bo may', 'bố mày', 'chich', 'địt mẹ', 'dit me', 'lồn mẹ', 'lon me',
  // English
  'fuck', 'fucker', 'motherfucker', 'shit', 'bitch', 'bastard',
  'asshole', 'cunt', 'dick', 'pussy', 'nigger', 'faggot', 'slut',
  'whore', 'retard',
];

// Map ký tự "na ná" về chữ chuẩn để phát hiện lách:
//   l → i, I → l, 1 → i, 0 → o, 5 → s, 3 → e, 4 → a, @ → a, $ → s, 7 → t
const HOMOGLYPHS = {
  '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g',
  '@': 'a', '$': 's', '!': 'i', '|': 'i', '¡': 'i',
  // Ký tự Cyrillic/Greek trông giống Latin
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x',
  'к': 'k', 'т': 't', 'ν': 'v', 'ο': 'o', 'ρ': 'p',
};

// Loại dấu tiếng Việt + ký tự combining
function stripDiacritics(s) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'd');
}

// Chuẩn hoá: lower → bỏ dấu → map homoglyph → giữ [a-z0-9] → sau đó
// (a) giữ nguyên để bắt cụm có/không space; (b) tạo bản "gộp" để bắt lách.
function normalizeText(text) {
  const lower = String(text || '').toLowerCase();
  const noDia = stripDiacritics(lower);
  const mapped = Array.from(noDia).map((ch) => HOMOGLYPHS[ch] || ch).join('');
  // Bản có khoảng trắng (để log/hiển thị) — chỉ giữ chữ, số, khoảng trắng
  const spaced = mapped.replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
  // Bản gộp: bỏ hết ký tự không phải chữ/số + rút gọn ký tự lặp liên tiếp (>=3 → 1)
  const compact = mapped.replace(/[^a-z0-9]+/g, '').replace(/([a-z0-9])\1{2,}/g, '$1');
  return { spaced, compact };
}

let bannedListCache = null;
function getBannedList() {
  if (bannedListCache) return bannedListCache;
  const extra = String(process.env.BANNED_WORDS || '')
    .split(',').map((s) => s.trim()).filter(Boolean);
  const raw = [...DEFAULT_BANNED, ...extra];
  // Chuẩn hoá mỗi từ về hai dạng: có space và compact
  bannedListCache = raw.map((w) => {
    const n = normalizeText(w);
    return { display: w, spaced: n.spaced, compact: n.compact };
  }).filter((x) => x.compact.length >= 2);
  return bannedListCache;
}

function findBannedWord(text) {
  if (!text) return null;
  const { spaced, compact } = normalizeText(text);
  // Bản "gộp" để bắt lách bằng ký tự lạ (v.d "f u c k", "sh1t", "fuuuck")
  const compactPadded = ` ${compact} `;
  const spacedPadded = ` ${spaced} `;
  for (const w of getBannedList()) {
    // Với từ đơn: yêu cầu ranh giới từ ở bản spaced để tránh false-positive
    // (ví dụ "cc" trong "accept"). Với cụm có space chỉ dùng bản spaced.
    if (w.spaced.includes(' ')) {
      if (spacedPadded.includes(` ${w.spaced} `) || spacedPadded.includes(w.spaced)) return w.display;
    } else {
      const re = new RegExp(`(^|[^a-z0-9])${w.compact}([^a-z0-9]|$)`);
      if (re.test(spacedPadded)) return w.display;
      // Bản gộp: chỉ áp dụng cho từ >= 3 ký tự để giảm false-positive
      if (w.compact.length >= 3 && compactPadded.includes(w.compact)) return w.display;
    }
  }
  return null;
}

// Cho phép test/reset cache khi thay env
function _resetBannedCache() { bannedListCache = null; }

// Sanitize danh sách ảnh (dataURL/base64/https), cap 6 ảnh, mỗi ảnh <=300KB
function sanitizeImages(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const raw of list) {
    if (out.length >= 6) break;
    const s = String(raw || '').trim();
    if (!s) continue;
    if (s.length > 300 * 1024) continue;
    if (/^data:image\/(png|jpe?g|gif|webp);base64,/.test(s) || /^https?:\/\//.test(s)) {
      out.push(s);
    }
  }
  return out;
}

// Tính expiresAt để MongoDB tự dọn dữ liệu cũ
function computeExpiresAt({ channel, pinned, kind, deleted }) {
  if (deleted) {
    // Xoá mềm → hard-delete sau 30 ngày
    return new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  }
  if (pinned) return null;                    // ghim: giữ vô thời hạn
  if (kind === 'system') return null;         // system message giữ để user tra cứu
  const days = channel === 'broadcast'
    ? Number(process.env.BROADCAST_RETENTION_DAYS || 90)
    : Number(process.env.DIRECT_RETENTION_DAYS || 180);
  if (!days || days <= 0) return null;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

module.exports = { rateLimitOk, findBannedWord, sanitizeImages, computeExpiresAt, _resetBannedCache };
