// ============================================================
// GROUP-CHAT strict moderation
// Chặn: chia sẻ tài khoản/mật khẩu/email/SĐT/STK, chửi bậy,
// và các mánh lách như chấm/gạch/khoảng trắng/leet-speak.
// ============================================================

// Bỏ dấu tiếng Việt + lowercase
function stripDiacritics(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'd')
    .toLowerCase();
}

// Chuẩn hoá "đanh chặn trick": bỏ hết ký tự phân tách chèn giữa chữ
// (chấm, gạch, khoảng trắng, sao, ngoặc…) + đổi leet phổ biến.
function normalizeForFilter(text) {
  let s = stripDiacritics(text);
  // Leet-speak thường gặp
  s = s
    .replace(/[0]/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/[3]/g, 'e')
    .replace(/[4@]/g, 'a')
    .replace(/[5$]/g, 's')
    .replace(/[7]/g, 't')
    .replace(/[8]/g, 'b')
    .replace(/[9]/g, 'g');
  // Bỏ mọi ký tự KHÔNG phải chữ/số → chống mánh dấu chấm/khoảng trắng/gạch
  s = s.replace(/[^a-z0-9]+/g, '');
  return s;
}

// Danh sách từ khoá "tài khoản / rao bán acc / thông tin nhạy cảm"
const ACCOUNT_KWS = [
  'taikhoan', 'sotaikhoan', 'stk', 'nickname', 'nick',
  'matkhau', 'password', 'passwd', 'pass', 'pwd', 'username',
  'muabantk', 'muabantaikhoan', 'chiaseacc', 'bantk', 'muatk',
  'bantaikhoan', 'muataikhoan', 'chiasetaikhoan', 'sanacc', 'banacc',
  'ottp', 'otpma', 'mabao', 'macuaotp',
  'thengan', 'thetindung', 'sothe', 'cvv', 'sodutaikhoan',
  'vietcombank', 'techcombank', 'mbbank', 'acbbank', 'agribank', 'momo', 'zalopay',
];

// Danh sách chửi bậy (VN + EN) — sau khi normalize
const PROFANITY_KWS = [
  'dm', 'dcm', 'dmm', 'dmmm', 'vcl', 'vl', 'vloz', 'clm', 'clgt',
  'ditme', 'ditmemay', 'dume', 'dumemay', 'dumay', 'dume',
  'cailon', 'concho', 'chocho', 'chomay', 'succho', 'thangcho',
  'lon', 'buoi', 'cak', 'cac', 'dai', 'dit', 'lol', 'loz',
  'fuck', 'fck', 'shit', 'bitch', 'asshole', 'bastard', 'dick', 'pussy', 'cunt',
];

// Regex thô trên raw text
const RAW_PATTERNS = [
  { re: /[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}/i, reason: 'Cấm chia sẻ địa chỉ email trong nhóm' },
  { re: /(?:\+?84|0)(?:3|5|7|8|9)[\s.\-]?\d{2}[\s.\-]?\d{3}[\s.\-]?\d{3}/, reason: 'Cấm chia sẻ số điện thoại' },
  { re: /\b\d[\d\s.\-]{8,20}\d\b/, reason: 'Cấm chia sẻ dãy số dài (nghi số tài khoản / thẻ)' },
  { re: /https?:\/\/\S+/i, reason: 'Cấm chia sẻ liên kết ngoài trong nhóm chung' },
];

/**
 * Kiểm tra vi phạm nội dung nhóm chung.
 * @returns {null | { code, reason }}
 */
function detectGroupViolation(text) {
  const raw = String(text || '');
  if (!raw.trim()) return null;

  // 1) Regex trên raw text
  for (const p of RAW_PATTERNS) {
    if (p.re.test(raw)) return { code: 'pattern', reason: p.reason };
  }

  // 2) Normalize (chống trick chấm/leet) rồi so từ khoá
  const norm = normalizeForFilter(raw);

  for (const kw of ACCOUNT_KWS) {
    if (norm.includes(kw)) {
      return {
        code: 'account',
        reason: `Nội dung có dấu hiệu chia sẻ / trao đổi tài khoản (từ khoá: "${kw}"). Vui lòng không rao bán hay trao đổi tài khoản trong nhóm chung.`,
      };
    }
  }
  for (const kw of PROFANITY_KWS) {
    if (norm.includes(kw)) {
      return {
        code: 'profanity',
        reason: `Nội dung chứa ngôn từ không phù hợp (từ khoá: "${kw}"). Vui lòng giữ chuẩn mực.`,
      };
    }
  }

  // 3) Phát hiện mánh "chèn dấu chấm/khoảng trắng vào giữa từ"
  //    Nếu raw có nhiều ký tự phân tách xen kẽ giữa các chữ cái (v.d "t.a.i.k.h.o.a.n")
  //    thì cảnh báo chung.
  const sepRatio = (() => {
    const letters = raw.replace(/[^A-Za-zÀ-ỹ]/g, '').length;
    const seps = (raw.match(/[.\-_*\s]/g) || []).length;
    if (letters < 8) return 0;
    return seps / letters;
  })();
  if (sepRatio > 0.5) {
    return {
      code: 'evasion',
      reason: 'Phát hiện dùng dấu chấm/khoảng trắng chèn giữa các ký tự để lách bộ lọc. Vui lòng nhắn tin bình thường.',
    };
  }

  return null;
}

module.exports = { detectGroupViolation, normalizeForFilter };
