import React from 'react';
import { FiCloudSnow } from 'react-icons/fi';
import { useLanguage } from '../../context/LanguageContext';

const SnowToggle = ({ enabled, onToggle }) => {
  const { t } = useLanguage();
  const label = enabled ? (t('snow.off') || 'Tắt tuyết rơi') : (t('snow.on') || 'Bật tuyết rơi');
  return (
    <button
      type="button"
      onClick={onToggle}
      className="snow-toggle"
      aria-pressed={enabled}
      title={label}
    >
      <FiCloudSnow />
      <span className="snow-toggle__label">{label}</span>
      <span className={`snow-toggle__dot ${enabled ? 'is-on' : ''}`} />
    </button>
  );
};

export default SnowToggle;
