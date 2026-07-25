import React, { useEffect, useRef, useState } from 'react';
import { FiUsers } from 'react-icons/fi';

/**
 * UsingPill
 * -----------------------------------------------------------------
 * Hiển thị trạng thái "Using" cho account:
 *  - Có ít nhất 1 user đang được admin cấp quyền còn hiệu lực -> pill
 *    SÁNG lên (màu tím/indigo) với hiệu ứng live (halo dot + shimmer +
 *    breathing glow) — dùng lại phong cách LivePill nhưng tách class riêng
 *    "using-pill" để không đụng CSS pill hiện có.
 *  - Không có user nào được cấp quyền -> pill TỐI MỜ (opacity thấp,
 *    không animate) như trạng thái "off".
 *
 * Chuyển trạng thái được animate mượt qua transition trên opacity/filter.
 * Realtime: khi admin duyệt hoặc thu hồi (event access:changed từ backend)
 * trang cha refetch account -> prop `count` đổi -> pill tự "sáng/mờ".
 */
const UsingPill = ({ count = 0, label = 'Using' }) => {
  const ref = useRef(null);
  const [visible, setVisible] = useState(true);
  const active = Number(count) > 0;

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => setVisible(entries[0]?.isIntersecting ?? true),
      { threshold: 0.01 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <span
      ref={ref}
      className={`using-pill ${active ? 'is-active' : 'is-idle'}`}
      title={active
        ? `Đang có ${count} người dùng được cấp quyền`
        : 'Chưa cấp quyền cho ai — thu hồi hết hoặc chưa được duyệt'}
      aria-live="polite"
      style={visible ? undefined : { animationPlayState: 'paused' }}
    >
      <span className="using-pill__dot" />
      <FiUsers className="using-pill__icon" />
      <span className="using-pill__label">{label}</span>
      {active && count > 0 && <span className="using-pill__count">{count}</span>}
      <span className="using-pill__shimmer" aria-hidden="true" />
    </span>
  );
};

export default UsingPill;
