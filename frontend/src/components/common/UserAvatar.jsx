import React from 'react';
import { FiShield } from 'react-icons/fi';

/**
 * UserAvatar — hiển thị avatar người dùng đồng bộ toàn app.
 * Ưu tiên ảnh URL (props.src). Fallback: chữ cái đầu + màu theo role/name.
 *
 * Đặt CSS bên ngoài: kích thước điều khiển bằng `size` (px) hoặc className.
 */

// Rewrite Cloudinary URLs to request a higher-resolution crop so avatars
// stay sharp on high-DPI screens and when displayed at larger sizes in modals.
const upsizeAvatarUrl = (src, size) => {
  if (!src || typeof src !== 'string') return src;
  const target = Math.max(96, Math.round(size * 2));
  try {
    if (src.includes('res.cloudinary.com') && src.includes('/upload/')) {
      // strip any prior width/height/crop segment right after /upload/
      const [head, tail] = src.split('/upload/');
      const cleaned = tail.replace(/^([a-z]_[^/]+\/)+/i, '');
      return `${head}/upload/c_fill,g_auto:face,w_${target},h_${target},dpr_auto,f_auto,q_auto/${cleaned}`;
    }
  } catch { /* noop */ }
  return src;
};

const hueFor = (s) => {
  let h = 0;
  for (let i = 0; i < (s || '').length; i++) h = (h * 31 + s.charCodeAt(i)) & 0xffff;
  return h % 360;
};

const UserAvatar = ({
  src,
  name,
  role = 'user',
  size = 32,
  className = '',
  showRing = false,
  title,
}) => {
  const isAdmin = role === 'admin';
  const isSystem = role === 'system';
  const isMine = role === 'user-mine';
  const initial = (name || '?').trim().charAt(0).toUpperCase();

  const style = {
    width: size,
    height: size,
    fontSize: Math.max(11, Math.round(size * 0.42)),
  };

  const roleClass = isAdmin
    ? 'user-avatar--admin'
    : isSystem
      ? 'user-avatar--system'
      : isMine
        ? 'user-avatar--mine'
        : 'user-avatar--user';

  if (src) {
    const displaySrc = upsizeAvatarUrl(src, size);
    return (
      <img
        src={displaySrc}
        alt={name || 'avatar'}
        loading="lazy"
        decoding="async"
        title={title || name || ''}
        className={`user-avatar user-avatar--img ${roleClass} ${showRing ? 'user-avatar--ring' : ''} ${className}`}
        style={style}
        onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.dataset.failed = '1'; }}
      />
    );
  }

  const bg = isAdmin
    ? undefined
    : isSystem
      ? undefined
      : isMine
        ? undefined
        : `linear-gradient(135deg, hsl(${hueFor(name)},65%,52%), hsl(${(hueFor(name) + 40) % 360},65%,40%))`;

  return (
    <div
      className={`user-avatar ${roleClass} ${showRing ? 'user-avatar--ring' : ''} ${className}`}
      style={{ ...style, ...(bg ? { background: bg } : {}) }}
      title={title || name || ''}
    >
      {isSystem ? <FiShield size={Math.round(size * 0.5)} /> : initial}
    </div>
  );
};

export default UserAvatar;
