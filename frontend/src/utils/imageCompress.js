// Nén ảnh client-side trước khi upload để giảm dung lượng lưu Mongo.
// - Downscale cạnh dài về tối đa MAX_DIM
// - Xuất webp nếu trình duyệt hỗ trợ, fallback jpeg
// - Trả về dataURL. Nếu vẫn > MAX_BYTES, giảm chất lượng đến khi đạt.

const MAX_DIM = 1600;
const MAX_BYTES = 250 * 1024; // 250KB / ảnh
const QUALITIES = [0.82, 0.72, 0.62, 0.5, 0.4];

const supportsWebp = (() => {
  try {
    const c = document.createElement('canvas');
    return c.toDataURL('image/webp').startsWith('data:image/webp');
  } catch (_) { return false; }
})();

function readFileToImg(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => resolve(img);
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export async function compressImageFile(file) {
  if (!file) return null;
  if (!/^image\//.test(file.type)) throw new Error('Chỉ chấp nhận ảnh');
  // GIF: giữ nguyên (có thể là animation); chỉ chấp nhận < 1MB
  if (file.type === 'image/gif') {
    if (file.size > 1 * 1024 * 1024) throw new Error('GIF quá lớn (>1MB)');
    return await new Promise((r) => { const rd = new FileReader(); rd.onload = () => r(String(rd.result || '')); rd.readAsDataURL(file); });
  }
  const img = await readFileToImg(file);
  let { width, height } = img;
  const ratio = Math.min(1, MAX_DIM / Math.max(width, height));
  width = Math.round(width * ratio);
  height = Math.round(height * ratio);
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const mime = supportsWebp ? 'image/webp' : 'image/jpeg';
  for (const q of QUALITIES) {
    const url = canvas.toDataURL(mime, q);
    if (url.length <= MAX_BYTES * 1.37) return url; // dataURL base64 ~1.37x binary
  }
  return canvas.toDataURL(mime, 0.35);
}

export async function compressImageFiles(files, max = 6) {
  const out = [];
  for (const f of Array.from(files).slice(0, max)) {
    try { const u = await compressImageFile(f); if (u) out.push(u); }
    catch (e) { console.warn('compress fail:', e.message); }
  }
  return out;
}
