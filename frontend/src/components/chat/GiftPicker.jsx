import React from 'react';
import { GIFTS, GIFT_MAP } from '../../utils/giftLibrary';
import './gift.css';

/**
 * <AnimatedGift giftId="heart-beat" size={96} />
 * Render 1 gift động (emoji + CSS animation) — dùng trong message bubble.
 */
export const AnimatedGift = ({ giftId, size = 96, showLabel = false }) => {
  const g = GIFT_MAP.get(giftId);
  if (!g) return null;
  return (
    <div className="gift-frame" style={{ ['--gift-color']: g.color, ['--gift-size']: `${size}px` }}>
      <div className={`gift-emoji ${g.anim}`}>{g.emoji}</div>
      {showLabel && <div className="gift-label">{g.label}</div>}
    </div>
  );
};

/**
 * <GiftPicker onPick={(giftId) => ...} onClose={...} />
 * Grid 24 gift động. Không phụ thuộc mạng — hoạt động offline.
 */
export const GiftPicker = ({ onPick, onClose }) => {
  return (
    <div className="gift-picker" role="dialog" aria-label="Chọn quà tặng">
      <div className="gift-picker__head">
        <span>🎁 Gửi quà tặng động</span>
        {onClose && (
          <button type="button" className="gift-picker__close" onClick={onClose} aria-label="Đóng">
            ×
          </button>
        )}
      </div>
      <div className="gift-picker__grid">
        {GIFTS.map((g) => (
          <button
            key={g.id}
            type="button"
            className="gift-picker__item"
            title={g.label}
            onClick={() => onPick && onPick(g.id)}
            style={{ ['--gift-color']: g.color }}
          >
            <span className={`gift-emoji ${g.anim}`}>{g.emoji}</span>
            <span className="gift-picker__label">{g.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

export default GiftPicker;
