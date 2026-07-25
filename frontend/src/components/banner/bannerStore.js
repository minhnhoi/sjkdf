// Simple localStorage-backed banner config, broadcast across tabs via 'storage' event.
const KEY = 'banner:config:v1';

export const DEFAULT_BANNER = {
  enabled: true,
  text: 'Bạn cần hỗ trợ? — Telegram: Group Tinyhost',
  link: 'https://t.me/',
  bgFrom: '#a7f3d0',
  bgTo: '#38bdf8',
  textColor: '#ffffff',
  direction: 'left', // 'left' = text runs right→left; 'right' = left→right
  speed: 30, // seconds per single pass; lower = faster
  pauseMs: 2000, // wait between cycles (each line + between lines)
};

export const loadBanner = () => {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_BANNER };
    return { ...DEFAULT_BANNER, ...JSON.parse(raw) };
  } catch (_) {
    return { ...DEFAULT_BANNER };
  }
};

export const saveBanner = (cfg) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(cfg));
    window.dispatchEvent(new CustomEvent('banner:changed', { detail: cfg }));
  } catch (_) {}
};
