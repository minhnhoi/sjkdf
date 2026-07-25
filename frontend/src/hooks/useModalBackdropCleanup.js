import { useEffect } from 'react';

/**
 * FIX v1.12.1 — Sửa lỗi "NotFoundError: Failed to execute 'removeChild' on 'Node'"
 * xảy ra khi spam mở/đóng modal.
 *
 * Nguyên nhân cũ: hook tự gọi removeChild() lên `.modal-backdrop` do
 * React-Bootstrap render qua Portal. React vẫn giữ tham chiếu đến node đó,
 * commit tiếp theo cố removeChild lại -> throw -> trắng trang.
 *
 * Nguyên tắc mới:
 *   1. TUYỆT ĐỐI không removeChild bất cứ DOM nào mà React (kể cả Portal) đang quản lý.
 *   2. Với backdrop mồ côi: chỉ ẨN bằng CSS (display:none) — React sẽ dọn ở commit sau.
 *   3. Chỉ trực tiếp sửa `class` / `style` / `aria-hidden` / `inert` trên <body>/<html>.
 *   4. Bỏ listener `pointerdown` (gây race khi spam click).
 */

const isBrowser = () =>
  typeof window !== 'undefined' && typeof document !== 'undefined';

const hasLiveModal = () => {
  if (!isBrowser()) return false;
  return document.querySelector('.modal.show') !== null;
};

const HIDE_ATTR = 'data-orphan-backdrop-hidden';

function hideOrphanBackdrops() {
  document.querySelectorAll('.modal-backdrop').forEach((el) => {
    if (el.getAttribute(HIDE_ATTR) === '1') return;
    el.setAttribute(HIDE_ATTR, '1');
    el.style.display = 'none';
    el.style.pointerEvents = 'none';
    el.style.opacity = '0';
  });
}

function restoreBodyState() {
  const clean = (el) => {
    if (!el) return;
    el.classList.remove('modal-open');
    el.style.removeProperty('overflow');
    el.style.removeProperty('padding-right');
  };
  clean(document.body);
  clean(document.documentElement);

  const root = document.getElementById('root');
  if (root?.parentElement) {
    Array.from(root.parentElement.children).forEach((el) => {
      if (el.getAttribute('aria-hidden') === 'true') el.removeAttribute('aria-hidden');
      if (el.hasAttribute('inert')) el.removeAttribute('inert');
    });
  }
}

export function sweepModalArtifacts() {
  if (!isBrowser()) return;
  if (hasLiveModal()) return; // còn modal đang mở -> đừng đụng gì
  hideOrphanBackdrops();
  restoreBodyState();
}

export default function useModalBackdropCleanup() {
  useEffect(() => {
    if (!isBrowser()) return;

    let timer = null;
    let disposed = false;
    const schedule = (delay = 300) => {
      if (disposed) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        sweepModalArtifacts();
      }, delay);
    };

    // Chỉ theo dõi class của <body> để biết modal đã đóng xong
    const observer = new MutationObserver(() => schedule(300));
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['class'],
    });

    const onNav = () => schedule(0);
    window.addEventListener('hashchange', onNav);
    window.addEventListener('popstate', onNav);

    return () => {
      disposed = true;
      observer.disconnect();
      if (timer) clearTimeout(timer);
      window.removeEventListener('hashchange', onNav);
      window.removeEventListener('popstate', onNav);
    };
  }, []);
}
