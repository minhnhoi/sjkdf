require('dotenv').config();
/**
 * Passport configuration: Google + Facebook OAuth 2.0 strategies (stateless).
 *
 * v5:
 *  - Facebook strategy KIỂM TRA TUỔI TÀI KHOẢN qua Graph API field `created_time`.
 *    Nếu tài khoản mới hơn FACEBOOK_MIN_AGE_DAYS (mặc định 60) ⇒ chặn.
 *    Nếu Graph không trả `created_time` (Meta có thể không expose cho một số app):
 *      - FACEBOOK_STRICT_AGE_CHECK=true  ⇒ chặn để an toàn.
 *      - FACEBOOK_STRICT_AGE_CHECK=false (mặc định) ⇒ cho qua, chỉ log cảnh báo.
 */
const crypto = require('crypto');
const https = require('https');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const FacebookStrategy = require('passport-facebook').Strategy;
const User = require('../models/User');
const { uploadRemoteUrl } = require('../services/cloudinaryService');

const BACKEND_URL = process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`;
const FB_MIN_AGE_DAYS = Math.max(0, parseInt(process.env.FACEBOOK_MIN_AGE_DAYS || '60', 10));
const FB_STRICT = String(process.env.FACEBOOK_STRICT_AGE_CHECK || 'false').toLowerCase() === 'true';
const FB_GRAPH_VERSION = process.env.FACEBOOK_GRAPH_VERSION || 'v18.0';

/** Fetch JSON qua https, promise-based. */
function fetchJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (r) => {
      let data = '';
      r.on('data', (c) => (data += c));
      r.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

/**
 * Gọi Graph API lấy created_time của user. Trả về:
 *   { createdAt: Date|null, raw: object }
 * Nếu Facebook không trả created_time (phần lớn app không được cấp), createdAt = null.
 */
async function fetchFacebookAccountCreatedAt(accessToken) {
  const appSecret = process.env.FACEBOOK_APP_SECRET;
  const proof = appSecret
    ? crypto.createHmac('sha256', appSecret).update(accessToken).digest('hex')
    : null;
  const params = new URLSearchParams({
    fields: 'id,created_time',
    access_token: accessToken,
  });
  if (proof) params.set('appsecret_proof', proof);
  const url = `https://graph.facebook.com/${FB_GRAPH_VERSION}/me?${params.toString()}`;
  const data = await fetchJson(url);
  const t = data && data.created_time;
  return { createdAt: t ? new Date(t) : null, raw: data };
}


/** Đưa URL avatar OAuth về bản kích thước lớn hơn (Google/FB trả về bản nhỏ mặc định). */
function upsizeOAuthAvatar(url, provider) {
  if (!url) return url;
  try {
    if (provider === 'google') {
      // Google avatar dạng ...=s96-c → nâng lên s512-c
      return url.replace(/=s\d+-c(?:$|\?)/, '=s512-c');
    }
    if (provider === 'facebook') {
      // Ép graph.facebook.com trả bản 1024
      return url.replace(/type=\w+/, 'type=large') +
        (url.includes('?') ? '&' : '?') + 'width=1024&height=1024';
    }
  } catch (_) {}
  return url;
}

/** Best-effort: upload avatar OAuth lên Cloudinary; fallback URL gốc. */
async function persistOAuthAvatar(rawUrl, provider, providerId) {
  const large = upsizeOAuthAvatar(rawUrl, provider);
  if (!large) return '';
  try {
    const uploaded = await uploadRemoteUrl(large, {
      folder: 'oauth-avatar',
      publicIdHint: `${provider}_${providerId}_${Date.now()}`,
    });
    if (uploaded && uploaded.secureUrl) return uploaded.secureUrl;
  } catch (_) {}
  return large;
}

async function upsertOAuthUser({ provider, providerId, email, displayName, avatar }) {
  if (!email) {
    const err = new Error(`Tài khoản ${provider} không chia sẻ email. Vui lòng cấp quyền email hoặc đăng nhập bằng cách khác.`);
    err.status = 400;
    throw err;
  }
  email = String(email).toLowerCase().trim();

  let user = await User.findOne({ provider, providerId });
  if (user) return user;

  user = await User.findOne({ email });
  if (user) {
    user.provider = provider;
    user.providerId = providerId;
    if (!user.avatar && avatar) user.avatar = avatar;
    await user.save();
    return user;
  }

  user = await User.create({
    email,
    displayName: displayName || email.split('@')[0],
    provider,
    providerId,
    avatar: avatar || '',
  });
  return user;
}

/* --------------------------------- Google -------------------------------- */
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  passport.use(new GoogleStrategy(
    {
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: `${BACKEND_URL}/api/auth/oauth/google/callback`,
    },
    async (_accessToken, _refreshToken, profile, done) => {
      try {
        const avatarUrl = await persistOAuthAvatar(profile.photos?.[0]?.value, 'google', profile.id);
        const user = await upsertOAuthUser({
          provider: 'google',
          providerId: profile.id,
          email: profile.emails?.[0]?.value,
          displayName: profile.displayName,
          avatar: avatarUrl,
        });
        return done(null, user);
      } catch (err) { return done(err, null); }
    }
  ));
} else {
  console.warn('[oauth] GOOGLE_CLIENT_ID/SECRET chưa cấu hình — bỏ qua Google strategy.');
}

/* -------------------------------- Facebook ------------------------------- */
if (process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET) {
  passport.use(new FacebookStrategy(
    {
      clientID: process.env.FACEBOOK_APP_ID,
      clientSecret: process.env.FACEBOOK_APP_SECRET,
      callbackURL: `${BACKEND_URL}/api/auth/oauth/facebook/callback`,
      profileFields: ['id', 'displayName', 'emails', 'photos'],
      graphAPIVersion: FB_GRAPH_VERSION,
      enableProof: true,
    },
    async (accessToken, _refreshToken, profile, done) => {
      try {
        // ---- Kiểm tra tuổi tài khoản Facebook trước khi upsert ----
        let ageOk = true;
        let ageReason = null;
        try {
          const { createdAt } = await fetchFacebookAccountCreatedAt(accessToken);
          if (createdAt) {
            const days = (Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24);
            if (days < FB_MIN_AGE_DAYS) {
              ageOk = false;
              ageReason = `facebook_account_too_new_${Math.floor(days)}d`;
              console.warn(`[oauth/facebook] REJECT: account ${profile.id} chỉ ${days.toFixed(1)} ngày (< ${FB_MIN_AGE_DAYS}).`);
            } else {
              console.log(`[oauth/facebook] OK: account ${profile.id} đã ${Math.floor(days)} ngày.`);
            }
          } else {
            // Facebook không trả created_time.
            if (FB_STRICT) {
              ageOk = false;
              ageReason = 'facebook_account_age_unknown';
              console.warn('[oauth/facebook] STRICT MODE: không xác định được tuổi tài khoản → chặn.');
            } else {
              console.warn('[oauth/facebook] WARN: Graph không trả created_time — bỏ qua kiểm tra tuổi.');
            }
          }
        } catch (e) {
          console.warn('[oauth/facebook] Không gọi được Graph API để check tuổi:', e.message);
          if (FB_STRICT) { ageOk = false; ageReason = 'facebook_age_check_failed'; }
        }

        if (!ageOk) {
          // Trả về "user" giả mang flag để route xử lý redirect lỗi thân thiện,
          // KHÔNG upsert vào DB.
          return done(null, { __fbAgeRejected: true, __fbAgeReason: ageReason });
        }

        const avatarUrl = await persistOAuthAvatar(profile.photos?.[0]?.value, 'facebook', profile.id);
        const user = await upsertOAuthUser({
          provider: 'facebook',
          providerId: profile.id,
          email: profile.emails?.[0]?.value,
          displayName: profile.displayName,
          avatar: avatarUrl,
        });
        return done(null, user);
      } catch (err) { return done(err, null); }
    }
  ));
} else {
  console.warn('[oauth] FACEBOOK_APP_ID/SECRET chưa cấu hình — bỏ qua Facebook strategy.');
}

module.exports = passport;
