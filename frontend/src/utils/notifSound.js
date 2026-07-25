// Ping âm thanh nhẹ khi có tin nhắn mới (Web Audio API — không cần asset).
// Tôn trọng toggle trong localStorage: `notifSound` (default: on).
let ctx = null;
function ensureCtx() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch (_) { return null; }
  }
  return ctx;
}
export function playPing() {
  try {
    if (typeof window === 'undefined') return;
    if (localStorage.getItem('notifSound') === 'off') return;
    const c = ensureCtx(); if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(1320, t + 0.08);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.15, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + 0.3);
  } catch (_) { /* silent */ }
}
export function isSoundOn() {
  try { return localStorage.getItem('notifSound') !== 'off'; } catch (_) { return true; }
}
export function toggleSound() {
  try {
    const off = localStorage.getItem('notifSound') === 'off';
    localStorage.setItem('notifSound', off ? 'on' : 'off');
    return !off ? false : true;
  } catch (_) { return true; }
}
