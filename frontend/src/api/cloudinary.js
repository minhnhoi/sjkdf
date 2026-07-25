import api from './axios';

/**
 * cloudinaryApi — client giao tiếp với BE để upload trực tiếp lên Cloudinary
 * qua hệ thống multi-bucket luân chuyển.
 *
 * Flow chuẩn:
 *   1. `getSignature({ folder, bytes })` → BE trả về signed params + uploadUrl
 *   2. POST FormData thẳng lên `uploadUrl` (browser → Cloudinary, không qua BE)
 *   3. `commit({ bucketId, bytes })` → BE cộng dồn dung lượng đã dùng
 */
export const cloudinaryApi = {
  getSignature: ({ folder = 'chat', bytes = 0 } = {}) =>
    api.post('/cloudinary/signature', { folder, bytes }).then((r) => r.data),

  commit: ({ bucketId, bytes = 0 }) =>
    api.post('/cloudinary/commit', { bucketId, bytes }).then((r) => r.data),

  // Admin
  listBuckets: () => api.get('/cloudinary/buckets').then((r) => r.data),
  createBucket: (payload) => api.post('/cloudinary/buckets', payload).then((r) => r.data),
  updateBucket: (id, payload) => api.patch(`/cloudinary/buckets/${id}`, payload).then((r) => r.data),
  deleteBucket: (id) => api.delete(`/cloudinary/buckets/${id}`).then((r) => r.data),
  resetUsage: (id) => api.post(`/cloudinary/buckets/${id}/reset`).then((r) => r.data),
  syncFromCloudinary: (id) => api.post(`/cloudinary/buckets/${id}/sync`).then((r) => r.data),
  pingBucket: (id) => api.post(`/cloudinary/buckets/${id}/ping`).then((r) => r.data),
  pingAll: () => api.post('/cloudinary/buckets/ping-all').then((r) => r.data),
  destroy: ({ bucketId, publicId }) =>
    api.post('/cloudinary/destroy', { bucketId, publicId }).then((r) => r.data),
};

/**
 * Upload 1 file lên Cloudinary bằng signed upload (multi-bucket).
 * Trả về object attachment sẵn sàng gắn vào message.attachments[].
 */
export async function uploadToCloudinary(file, { folder = 'chat' } = {}) {
  if (!file) throw new Error('Chưa có file');
  const bytes = file.size || 0;
  const sig = await cloudinaryApi.getSignature({ folder, bytes });

  const form = new FormData();
  form.append('file', file);
  form.append('api_key', sig.apiKey);
  form.append('timestamp', String(sig.timestamp));
  form.append('signature', sig.signature);
  form.append('folder', sig.folder);
  if (sig.publicIdHint) form.append('public_id', sig.publicIdHint);

  const res = await fetch(sig.uploadUrl, { method: 'POST', body: form });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`Cloudinary upload lỗi (${res.status}): ${t.slice(0, 200)}`);
  }
  const data = await res.json();

  // Thông báo BE cộng dồn usage + fileCount. Await để lỗi (nếu có) không bị nuốt im lặng.
  try {
    await cloudinaryApi.commit({ bucketId: sig.bucketId, bytes: data.bytes || bytes });
  } catch (err) {
    // Không chặn attachment — nhưng log rõ để dễ debug khi số liệu không tăng.
    console.warn('[cloudinary] commit usage thất bại:', err?.response?.data || err?.message || err);
  }

  const isGif =
    (data.format || '').toLowerCase() === 'gif' ||
    (data.secure_url || '').toLowerCase().endsWith('.gif');
  const isVideo = (data.resource_type || '') === 'video';

  return {
    url: data.secure_url || data.url,
    publicId: data.public_id,
    bucketId: sig.bucketId,
    bucketIndex: sig.bucketIndex,
    type: isVideo ? 'video' : isGif ? 'gif' : 'image',
    width: data.width || 0,
    height: data.height || 0,
    bytes: data.bytes || bytes,
  };
}
