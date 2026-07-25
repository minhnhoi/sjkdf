import React, { useState } from 'react';
import { ICON_GROUPS, ICON_COUNT } from '../../utils/iconLibrary';
import './gift.css';

/**
 * <IconPicker onPick={(emoji) => ...} />
 * 120+ icon chia 7 nhóm. Không trùng lặp.
 */
export const IconPicker = ({ onPick }) => {
  const [tab, setTab] = useState(ICON_GROUPS[0].id);
  const group = ICON_GROUPS.find((g) => g.id === tab) || ICON_GROUPS[0];

  return (
    <div className="icon-picker" role="dialog" aria-label={`Chọn icon (${ICON_COUNT} icon)`}>
      <div className="icon-picker__tabs">
        {ICON_GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            className={`icon-picker__tab ${tab === g.id ? 'is-active' : ''}`}
            onClick={() => setTab(g.id)}
          >
            {g.label}
          </button>
        ))}
      </div>
      <div className="icon-picker__grid">
        {group.icons.map((e, i) => (
          <button
            key={`${e}-${i}`}
            type="button"
            className="icon-picker__cell"
            title={e}
            onClick={() => onPick && onPick(e)}
          >
            {e}
          </button>
        ))}
      </div>
    </div>
  );
};

export default IconPicker;
