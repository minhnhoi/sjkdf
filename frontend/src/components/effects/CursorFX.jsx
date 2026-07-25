import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './CursorFX.css';
import arrowUrl from './cursor-arrow.png';

/**
 * CursorFX v5 — con trỏ dạng hình ảnh mũi tên (arrowhead).
 *  - Render qua portal vào một container riêng gắn trực tiếp vào <body>
 *    để tránh ancestor có transform/filter làm lệch position: fixed.
 *  - Vị trí được tự hiệu chỉnh mỗi frame bằng getBoundingClientRect() để
 *    luôn nằm đúng (clientX, clientY) của chuột ở mọi trạng thái cuộn.
 *  - Container dùng z-index = 2147483647 + isolation:isolate nên luôn
 *    nằm trên mọi modal/overlay mà KHÔNG cần MutationObserver theo dõi
 *    body — observer cũ gây layout thrash mỗi khi Radix portal (tooltip,
 *    dropdown, dialog) mở/đóng, khiến <video>/<audio> giật, thanh tiến
 *    trình đứng và tiếng bị ngắt.
 */
const CursorFX = () => {
  const wrapRef = useRef(null);
  const rafRef = useRef(0);
  const posRef = useRef({ tx: -1000, ty: -1000 });
  const containerRef = useRef(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const el = document.createElement('div');
    el.setAttribute('data-lv-cursor-portal', '');
    el.style.cssText = 'position:static;pointer-events:none;';
    document.body.appendChild(el);
    containerRef.current = el;
    setMounted(true);
    return () => {
      if (el.parentNode) el.parentNode.removeChild(el);
      containerRef.current = null;
    };
  }, []);


  useEffect(() => {
    if (!mounted) return;
    const hasFinePointer = window.matchMedia('(pointer: fine)').matches;
    if (!hasFinePointer) return;

    document.documentElement.classList.add('lv-cursor-on');

    const mouse = {
      x: -1000, y: -1000,
      px: -1000, py: -1000,
      vx: 0, vy: 0,
      active: false,
      down: false,
    };
    window.__lvCursor = { x: -1000, y: -1000, vx: 0, vy: 0, active: false, down: false };

    const onMove = (e) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.active = true;
    };
    const onLeave = () => { mouse.active = false; };
    const onEnter = () => { mouse.active = true; };
    const onDown = () => { mouse.down = true; };
    const onUp = () => { mouse.down = false; };

    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('mouseleave', onLeave);
    window.addEventListener('mouseenter', onEnter);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);

    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      if (mouse.active) {
        const vx = (mouse.x - mouse.px) / Math.max(dt, 0.001);
        const vy = (mouse.y - mouse.py) / Math.max(dt, 0.001);
        mouse.vx = mouse.vx * 0.6 + vx * 0.4;
        mouse.vy = mouse.vy * 0.6 + vy * 0.4;
      } else {
        mouse.vx *= 0.85;
        mouse.vy *= 0.85;
      }
      mouse.px = mouse.x;
      mouse.py = mouse.y;

      window.__lvCursor.x = mouse.x;
      window.__lvCursor.y = mouse.y;
      window.__lvCursor.vx = mouse.vx;
      window.__lvCursor.vy = mouse.vy;
      window.__lvCursor.active = mouse.active;
      window.__lvCursor.down = mouse.down;

      const el = wrapRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        const dx = mouse.x - rect.left;
        const dy = mouse.y - rect.top;
        posRef.current.tx += dx;
        posRef.current.ty += dy;
        el.style.transform =
          `translate3d(${posRef.current.tx}px, ${posRef.current.ty}px, 0)`;
        el.style.opacity = mouse.active ? '1' : '0';
      }

      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('mouseenter', onEnter);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      document.documentElement.classList.remove('lv-cursor-on');
    };
  }, [mounted]);

  if (!mounted || !containerRef.current) return null;

  return createPortal(
    <div className="lv-cursor-root" aria-hidden="true">
      <div ref={wrapRef} className="lv-cursor-arrow">
        <img src={arrowUrl} alt="" draggable="false" />
      </div>
    </div>,
    containerRef.current
  );

};

export default CursorFX;
