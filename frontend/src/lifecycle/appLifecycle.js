/**
 * appLifecycle.js — Quản lý vòng đời 3 pha của ứng dụng để bảo đảm
 * intro video luôn mượt 60 FPS trên fullscreen.
 *
 *   PHASE 1 · BOOT        chỉ khởi tạo shell + IntroOverlay + video + skip
 *   PHASE 2 · INTRO       chỉ chạy video, skip, progress, listener tối thiểu
 *   PHASE 3 · APPLICATION chỉ mount phần còn lại SAU khi intro kết thúc,
 *                         qua một Task Queue có stagger 200ms (tránh CPU/GPU spike).
 *
 * Mọi hệ thống animation nặng (Snow, Matrix, particles, chart, polling…)
 * BẮT BUỘC kiểm tra `window.APP_STATE.introFinished` trước khi khởi động.
 */

// Global state — không dùng bundler singleton để mọi module (kể cả CSS-in-JS,
// legacy script) đều truy cập được cùng một object.
if (typeof window !== 'undefined' && !window.APP_STATE) {
  window.APP_STATE = {
    phase: 'BOOT',        // 'BOOT' | 'INTRO' | 'APPLICATION'
    introFinished: false,
  };
}

const listeners = new Set();

export const getAppState = () => window.APP_STATE;

export const setPhase = (phase) => {
  const state = window.APP_STATE;
  if (state.phase === phase) return;
  state.phase = phase;
  if (phase === 'APPLICATION') state.introFinished = true;
  // Toggle class trên <html> để CSS tự tắt hiệu ứng nặng trong lúc intro.
  const root = document.documentElement;
  if (phase === 'INTRO' || phase === 'BOOT') root.classList.add('intro-active');
  else root.classList.remove('intro-active');
  listeners.forEach((fn) => { try { fn(state); } catch {} });
};

export const onPhaseChange = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/**
 * runTaskQueue — chạy từng task cách nhau `gap` ms, mỗi task được
 * bọc trong `requestIdleCallback` (fallback rAF) để không cạnh tranh
 * với frame render đang chạy.
 *
 *   queue: Array<() => (void | Promise<void>)>
 */
export const runTaskQueue = (queue, { gap = 200 } = {}) => {
  const ric =
    window.requestIdleCallback ||
    ((cb) => window.requestAnimationFrame(() => cb({ timeRemaining: () => 8 })));

  let i = 0;
  const next = () => {
    if (i >= queue.length) return;
    const task = queue[i++];
    ric(async () => {
      try { await task(); } catch (err) { console.error('[taskQueue]', err); }
      setTimeout(next, gap);
    });
  };
  next();
};
