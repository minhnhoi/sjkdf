import React, { useEffect, useMemo, useState } from 'react';
import { FiEdit2, FiSend } from 'react-icons/fi';
import { loadBanner } from './bannerStore';
import { useAuth } from '../../context/AuthContext';
import BannerEditModal from './BannerEditModal';
import './banner.css';

const MarqueeBanner = () => {
  const { isAdmin } = useAuth();
  const [cfg, setCfg] = useState(loadBanner);
  const [showEdit, setShowEdit] = useState(false);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const onChange = () => setCfg(loadBanner());
    window.addEventListener('storage', onChange);
    window.addEventListener('banner:changed', onChange);
    return () => {
      window.removeEventListener('storage', onChange);
      window.removeEventListener('banner:changed', onChange);
    };
  }, []);

  const lines = useMemo(
    () => (cfg.text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean),
    [cfg.text],
  );

  const duration = Math.max(6, Number(cfg.speed) || 30);
  const pauseMs = Math.max(0, Number(cfg.pauseMs ?? 2000));

  // Reset cycle when text/lines change
  useEffect(() => {
    setIdx(0);
  }, [cfg.text]);

  // Advance to next line after a full scroll + pause
  useEffect(() => {
    if (!cfg.enabled || lines.length === 0) return;
    const total = duration * 1000 + pauseMs;
    const t = setTimeout(() => {
      setIdx((i) => (i + 1) % Math.max(1, lines.length));
    }, total);
    return () => clearTimeout(t);
  }, [idx, cfg.enabled, lines.length, duration, pauseMs]);

  if (!cfg.enabled) {
    return isAdmin ? (
      <div className="mb-3 text-end">
        <button className="btn btn-sm btn-outline-secondary" onClick={() => setShowEdit(true)}>
          <FiEdit2 className="me-1" /> Chỉnh sửa banner
        </button>
        <BannerEditModal show={showEdit} onClose={() => setShowEdit(false)} onSaved={setCfg} />
      </div>
    ) : null;
  }

  const currentLine = lines[idx] || cfg.text || '';
  const style = {
    background: `linear-gradient(90deg, ${cfg.bgFrom}, ${cfg.bgTo})`,
    color: cfg.textColor,
    '--marquee-duration': `${duration}s`,
  };
  const animName =
    cfg.direction === 'right' ? 'marquee-once-rtl' : 'marquee-once-ltr';

  return (
    <>
      <div className="marquee-banner mb-3" style={style} role="region" aria-label="Banner quảng cáo">
        <div className="marquee-banner__track">
          <div
            key={`${idx}-${currentLine}`}
            className="marquee-banner__group"
            style={{ animationName: animName }}
          >
            <span className="marquee-banner__item">
              <span>{currentLine}</span>
              {cfg.link ? (
                <a href={cfg.link} target="_blank" rel="noreferrer" className="marquee-banner__link">
                  <FiSend /> Liên hệ
                </a>
              ) : null}
            </span>
          </div>
        </div>
        {isAdmin && (
          <button
            type="button"
            className="marquee-banner__edit"
            onClick={() => setShowEdit(true)}
            title="Chỉnh sửa banner"
            aria-label="Chỉnh sửa banner"
          >
            <FiEdit2 />
          </button>
        )}
      </div>
      <BannerEditModal show={showEdit} onClose={() => setShowEdit(false)} onSaved={setCfg} />
    </>
  );
};

export default MarqueeBanner;
