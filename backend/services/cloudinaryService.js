/**
 * cloudinaryService — luân chuyển giữa nhiều kho Cloudinary + health-check.
 *
 * Chọn kho: enabled=true, index nhỏ nhất, còn dung lượng, ưu tiên apiStatus!='dead'.
 * Nếu tất cả kho còn dung lượng đều 'dead' thì vẫn thử cái ưu tiên nhất
 * (có thể mạng tạm lỗi trước đó).
 */
const crypto = require('crypto');
const CloudinaryBucket = require('../models/CloudinaryBucket');

async function pickActiveBucket({ requiredBytes = 0 } = {}) {
  const buckets = await CloudinaryBucket.find({ enabled: true })
    .select('+apiSecret')
    .sort({ index: 1 });
  const candidates = buckets.filter(
    (b) => (b.capacityBytes || 0) - (b.usedBytes || 0) >= requiredBytes
  );
  if (candidates.length === 0) return null;
  const alive = candidates.find((b) => b.apiStatus !== 'dead');
  return alive || candidates[0];
}

async function buildSignedUpload({ folder = 'chat', requiredBytes = 0, publicIdHint = '' } = {}) {
  const bucket = await pickActiveBucket({ requiredBytes });
  if (!bucket) {
    const err = new Error('Không còn kho Cloudinary nào còn dung lượng. Vui lòng thêm kho mới.');
    err.status = 507;
    throw err;
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const paramsToSign = { folder, timestamp };
  if (publicIdHint) paramsToSign.public_id = publicIdHint;

  const sortedString = Object.keys(paramsToSign)
    .sort()
    .map((k) => `${k}=${paramsToSign[k]}`)
    .join('&');
  const signature = crypto
    .createHash('sha1')
    .update(sortedString + bucket.apiSecret)
    .digest('hex');

  return {
    bucketId: String(bucket._id),
    bucketIndex: bucket.index,
    cloudName: bucket.cloudName,
    apiKey: bucket.apiKey,
    timestamp,
    signature,
    folder,
    uploadUrl: `https://api.cloudinary.com/v1_1/${bucket.cloudName}/auto/upload`,
    publicIdHint: publicIdHint || undefined,
  };
}

async function commitUsage(bucketId, bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  await CloudinaryBucket.findByIdAndUpdate(bucketId, {
    $inc: { usedBytes: n, fileCount: 1 },
  });
}

async function destroyResource(bucketId, publicId) {
  const bucket = await CloudinaryBucket.findById(bucketId).select('+apiSecret');
  if (!bucket) throw new Error('Bucket không tồn tại');
  const timestamp = Math.floor(Date.now() / 1000);
  const sortedString = `public_id=${publicId}&timestamp=${timestamp}`;
  const signature = crypto
    .createHash('sha1')
    .update(sortedString + bucket.apiSecret)
    .digest('hex');
  const url = `https://api.cloudinary.com/v1_1/${bucket.cloudName}/image/destroy`;
  const body = new URLSearchParams({
    public_id: publicId,
    api_key: bucket.apiKey,
    timestamp: String(timestamp),
    signature,
  });
  const res = await fetch(url, { method: 'POST', body });
  return res.json();
}

/**
 * Health-check 1 bucket:
 *   GET https://api.cloudinary.com/v1_1/{cloud}/usage
 *   Basic auth apiKey:apiSecret.
 * Nếu 200 → alive; đồng thời sync usedBytes = storage.usage (nếu có).
 * Nếu 401/403 → dead (sai key/secret). Nếu 404 → dead (sai cloud name).
 * Timeout/lỗi mạng → dead.
 */
async function pingBucket(bucket, { syncUsage = true, timeoutMs = 8000 } = {}) {
  const started = Date.now();
  const auth = Buffer.from(`${bucket.apiKey}:${bucket.apiSecret}`).toString('base64');
  const url = `https://api.cloudinary.com/v1_1/${bucket.cloudName}/usage`;
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  const patch = { apiCheckedAt: new Date(), apiError: '' };
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Basic ${auth}` },
      signal: controller.signal,
    });
    patch.apiLatencyMs = Date.now() - started;
    if (!res.ok) {
      patch.apiStatus = 'dead';
      patch.apiError = `HTTP ${res.status}`;
    } else {
      patch.apiStatus = 'alive';
      if (syncUsage) {
        try {
          const data = await res.json();
          // Cloudinary trả về storage.usage (bytes). Đồng bộ để hiển thị chính xác.
          const used =
            (data && data.storage && (data.storage.usage ?? data.storage.used_bytes)) || null;
          if (typeof used === 'number' && used >= 0) patch.usedBytes = used;
          // Cloudinary /usage cũng trả về tổng số resources — sync để hiển thị đúng số file.
          const resources =
            (data && (data.resources ?? (data.objects && data.objects.usage))) ?? null;
          if (typeof resources === 'number' && resources >= 0) patch.fileCount = resources;
        } catch (_) { /* ignore parse */ }
      }
    }
  } catch (e) {
    patch.apiLatencyMs = Date.now() - started;
    patch.apiStatus = 'dead';
    patch.apiError = (e && e.message) ? e.message.slice(0, 200) : 'network error';
  } finally {
    clearTimeout(t);
  }
  await CloudinaryBucket.findByIdAndUpdate(bucket._id, patch);
  return { ...patch, _id: bucket._id };
}

async function pingBucketById(id) {
  const b = await CloudinaryBucket.findById(id).select('+apiSecret');
  if (!b) throw new Error('Bucket không tồn tại');
  return pingBucket(b);
}

async function pingAllBuckets() {
  const buckets = await CloudinaryBucket.find({}).select('+apiSecret').sort({ index: 1 });
  const results = [];
  // Chạy song song nhưng giới hạn nhẹ (batch 5) tránh spam
  const batchSize = 5;
  for (let i = 0; i < buckets.length; i += batchSize) {
    const slice = buckets.slice(i, i + batchSize);
    // eslint-disable-next-line no-await-in-loop
    const r = await Promise.all(slice.map((b) => pingBucket(b).catch((e) => ({ error: e.message }))));
    results.push(...r);
  }
  return results;
}

/**
 * syncBucketFromCloudinary — lấy dữ liệu SIÊU CHÍNH XÁC trực tiếp từ Cloudinary
 * bằng Admin Search API. Duyệt qua toàn bộ resources (mọi resource_type), cộng
 * dồn `bytes` và đếm số file, sau đó ghi đè `usedBytes` và `fileCount` của bucket
 * trong MongoDB. Dùng khi user đã xoá file trực tiếp trên Cloudinary và muốn
 * đồng bộ lại số liệu hiển thị (không dựa vào /usage bị cache trễ hàng giờ).
 */
async function syncBucketFromCloudinary(id, { timeoutMs = 20000 } = {}) {
  const bucket = await CloudinaryBucket.findById(id).select('+apiSecret');
  if (!bucket) throw new Error('Bucket không tồn tại');
  const auth = Buffer.from(`${bucket.apiKey}:${bucket.apiSecret}`).toString('base64');
  const url = `https://api.cloudinary.com/v1_1/${bucket.cloudName}/resources/search`;

  let totalBytes = 0;
  let totalCount = 0;
  let nextCursor = null;
  let pages = 0;
  const started = Date.now();
  const patch = { apiCheckedAt: new Date(), apiError: '' };

  try {
    // Duyệt tối đa 200 trang * 500 = 100k file (đủ cho 25GB kho)
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), timeoutMs);
      const body = { expression: '', max_results: 500, with_field: [] };
      if (nextCursor) body.next_cursor = nextCursor;
      let res;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(t);
      }
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const err = new Error(`Cloudinary search HTTP ${res.status}: ${errText.slice(0, 200)}`);
        err.status = res.status;
        throw err;
      }
      const data = await res.json();
      const resources = Array.isArray(data.resources) ? data.resources : [];
      for (const r of resources) {
        totalBytes += Number(r.bytes) || 0;
        totalCount += 1;
      }
      nextCursor = data.next_cursor || null;
      pages += 1;
      if (!nextCursor || pages >= 200) break;
    }
    patch.usedBytes = totalBytes;
    patch.fileCount = totalCount;
    patch.apiStatus = 'alive';
    patch.apiLatencyMs = Date.now() - started;
  } catch (e) {
    patch.apiLatencyMs = Date.now() - started;
    patch.apiStatus = 'dead';
    patch.apiError = (e && e.message) ? e.message.slice(0, 200) : 'sync error';
    await CloudinaryBucket.findByIdAndUpdate(bucket._id, patch);
    throw e;
  }

  const updated = await CloudinaryBucket.findByIdAndUpdate(bucket._id, patch, { new: true });
  return updated;
}


/**
 * uploadRemoteUrl — tải một URL ảnh public về Cloudinary bằng Upload API
 * (dùng cho avatar OAuth Google/Facebook). Trả về secure_url + bytes hoặc null.
 */
async function uploadRemoteUrl(remoteUrl, { folder = 'oauth-avatar', publicIdHint = '', timeoutMs = 15000 } = {}) {
  if (!remoteUrl || !/^https?:\/\//i.test(remoteUrl)) return null;
  const bucket = await pickActiveBucket({ requiredBytes: 0 });
  if (!bucket) return null;
  const timestamp = Math.floor(Date.now() / 1000);
  const paramsToSign = { folder, timestamp };
  if (publicIdHint) paramsToSign.public_id = publicIdHint;
  const sortedString = Object.keys(paramsToSign).sort().map((k) => `${k}=${paramsToSign[k]}`).join('&');
  const signature = crypto.createHash('sha1').update(sortedString + bucket.apiSecret).digest('hex');

  const body = new URLSearchParams({
    file: remoteUrl,
    api_key: bucket.apiKey,
    timestamp: String(timestamp),
    signature,
    folder,
  });
  if (publicIdHint) body.set('public_id', publicIdHint);

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`https://api.cloudinary.com/v1_1/${bucket.cloudName}/image/upload`, {
      method: 'POST',
      body,
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data && data.secure_url) {
      try { await commitUsage(bucket._id, Number(data.bytes) || 0); } catch (_) {}
      return { secureUrl: data.secure_url, bytes: Number(data.bytes) || 0, bucketId: String(bucket._id) };
    }
    return null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(t);
  }
}

module.exports = {
  pickActiveBucket,
  buildSignedUpload,
  commitUsage,
  destroyResource,
  pingBucket,
  pingBucketById,
  pingAllBuckets,
  syncBucketFromCloudinary,
  uploadRemoteUrl,
};
