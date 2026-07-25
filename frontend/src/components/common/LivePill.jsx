import React, { useEffect, useRef, useState } from 'react';

const VARIANT_CLS = {
  green: '',
  indigo: 'live-pill--indigo',
  pink: 'live-pill--pink',
  amber: 'live-pill--amber',
  sky: 'live-pill--sky',
};

/**
 * LivePill — hiệu ứng "Live" mượt, tối ưu GPU.
 * - Dùng IntersectionObserver để chỉ animate khi thấy trên màn hình.
 * - Chỉ animate transform/opacity (compositor-only) -> không gây layout/paint.
 * - Tôn trọng prefers-reduced-motion (đã xử lý trong CSS).
 */
const LivePill = ({ label = 'Live', variant = 'green', className = '' }) => {
  const ref = useRef(null);
  const [visible, setVisible] = useState(true);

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
      className={`live-pill ${VARIANT_CLS[variant] || ''} ${className}`}
      aria-live="polite"
      style={visible ? undefined : { animationPlayState: 'paused' }}
    >
      <span className="live-pill__dot" />
      {label}
      <span className="live-pill__bars" aria-hidden="true">
        <i /><i /><i />
      </span>
      <span className="live-pill__shimmer" aria-hidden="true" />
    </span>
  );
};

export default LivePill;
