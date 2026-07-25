import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import cursorArrowUrl from './cursor-arrow.png';

/**
 * Snow v3 — mô phỏng vật lý chân thật + va chạm bám sát hình dạng con trỏ:
 *  - Va chạm chuột dùng MASK ALPHA của ảnh cursor (không phải hình tròn).
 *  - Với mỗi pixel bên ngoài vùng ảnh mờ, tính sẵn "khoảng cách tới pixel đục
 *    gần nhất" và vector đơn vị hướng ra (distance field + gradient) — bông
 *    tuyết bị đẩy theo pháp tuyến gần nhất của silhouette con trỏ.
 *  - Nếu ảnh chưa tải xong: tạm rơi tự nhiên (không va chạm), không crash.
 */

// Kích thước mask trùng với kích thước hiển thị của cursor (CursorFX.css: 22x24).
const CURSOR_W = 22;
const CURSOR_H = 24;
// Bán kính vùng ảnh hưởng TÍNH TỪ MÉP silhouette (px).
const INFLUENCE = 26;

// Precompute mask + distance field một lần cho cả app.
let __maskPromise = null;
function loadCursorMask() {
  if (__maskPromise) return __maskPromise;
  __maskPromise = new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = CURSOR_W, h = CURSOR_H;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const cx = c.getContext('2d');
        cx.drawImage(img, 0, 0, w, h);
        const data = cx.getImageData(0, 0, w, h).data;
        const opaque = new Uint8Array(w * h);
        const opaqueList = [];
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const a = data[(y * w + x) * 4 + 3];
            if (a > 96) {
              opaque[y * w + x] = 1;
              opaqueList.push(x, y);
            }
          }
        }
        // Distance field + gradient (outward normal) — brute force, kích thước bé.
        const dist = new Float32Array(w * h);
        const gx = new Float32Array(w * h);
        const gy = new Float32Array(w * h);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = y * w + x;
            if (opaque[idx]) {
              dist[idx] = 0; gx[idx] = 0; gy[idx] = 0;
              continue;
            }
            let best = Infinity, bx = 0, by = 0;
            for (let k = 0; k < opaqueList.length; k += 2) {
              const dx = x - opaqueList[k];
              const dy = y - opaqueList[k + 1];
              const d2 = dx * dx + dy * dy;
              if (d2 < best) { best = d2; bx = dx; by = dy; }
            }
            const d = Math.sqrt(best);
            dist[idx] = d;
            if (d > 0.0001) { gx[idx] = bx / d; gy[idx] = by / d; }
          }
        }
        resolve({ w, h, opaque, dist, gx, gy });
      } catch (e) {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = cursorArrowUrl;
  });
  return __maskPromise;
}

const Snow = ({ enabled = true }) => {
  const canvasRef = useRef(null);
  const rafRef = useRef(0);
  const flakesRef = useRef([]);
  const sparksRef = useRef([]);
  const maskRef = useRef(null);
  const stateRef = useRef({
    w: 0, h: 0, dpr: 1, t: 0,
    wind: 0, windTarget: 0,
    target: 0, spawnAcc: 0,
  });
  const enabledRef = useRef(enabled);
  const [mounted, setMounted] = useState(enabled);

  useEffect(() => {
    enabledRef.current = enabled;
    if (enabled) setMounted(true);
  }, [enabled]);

  useEffect(() => {
    if (!mounted) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    loadCursorMask().then((m) => { maskRef.current = m; });

    const makeFlake = (w, spawnFromTop = true) => {
      const depth = Math.pow(Math.random(), 1.6);
      const radius = 0.7 + depth * 3.2;
      const vTerm = 30 + depth * 90 + Math.random() * 12;
      return {
        x: Math.random() * w,
        y: spawnFromTop
          ? (-12 - Math.random() * 80)
          : Math.random() * stateRef.current.h,
        vx: (Math.random() - 0.5) * 6,
        vy: vTerm * 0.6,
        r: radius,
        depth,
        mass: 0.4 + depth * 1.6,
        vTerm,
        sway: 2 + Math.random() * 5,
        swaySpeed: 0.25 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.4,
        alpha: 0.45 + depth * 0.5,
        twinkle: 0.5 + Math.random() * 0.5,
      };
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      stateRef.current.dpr = dpr;
      stateRef.current.w = w;
      stateRef.current.h = h;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stateRef.current.target = Math.min(180, Math.floor((w * h) / 15000));
    };


    // Snow bám viewport (fixed), không cần theo doc-height nữa.


    let last = performance.now();
    const draw = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = stateRef.current;
      s.t += dt;

      if (Math.random() < 0.005) s.windTarget = (Math.random() - 0.5) * 14;
      s.wind += (s.windTarget - s.wind) * Math.min(1, dt * 0.4);

      if (enabledRef.current) {
        const spawnRate = s.target / 4;
        s.spawnAcc += spawnRate * dt;
        while (s.spawnAcc >= 1 && flakesRef.current.length < s.target) {
          flakesRef.current.push(makeFlake(s.w, true));
          s.spawnAcc -= 1;
        }
        if (flakesRef.current.length >= s.target) s.spawnAcc = 0;
      }

      ctx.clearRect(0, 0, s.w, s.h);

      const cur = (typeof window !== 'undefined') ? window.__lvCursor : null;
      const cursorActive = !!(cur && cur.active);
      const cx = cursorActive ? cur.x : -99999;
      const cy = cursorActive ? cur.y : -99999;
      const cvx = cursorActive ? (cur.vx || 0) : 0;
      const cvy = cursorActive ? (cur.vy || 0) : 0;
      const cSpeed = Math.hypot(cvx, cvy);

      const mask = maskRef.current;
      const MW = mask ? mask.w : 0;
      const MH = mask ? mask.h : 0;
      // Bounding box va chạm: silhouette + INFLUENCE ở mọi phía.
      const BOX_L = -INFLUENCE;
      const BOX_T = -INFLUENCE;
      const BOX_R = MW + INFLUENCE;
      const BOX_B = MH + INFLUENCE;

      for (let i = flakesRef.current.length - 1; i >= 0; i--) {
        const f = flakesRef.current[i];

        f.phase += f.swaySpeed * dt;
        const swayAx = Math.cos(f.phase) * f.sway * f.swaySpeed;
        const windAx = s.wind * (0.15 + f.depth * 0.35);

        const gravA = (f.vTerm - f.vy) * 1.6;

        let ax = swayAx + windAx;
        let ay = gravA;

        // Va chạm dựa trên mask con trỏ
        if (cursorActive && mask) {
          const lx = f.x - cx;      // toạ độ trong khung ảnh cursor (hotspot ở top-left)
          const ly = f.y - cy;
          if (lx > BOX_L && lx < BOX_R && ly > BOX_T && ly < BOX_B) {
            // Kẹp về cell gần nhất trong mask
            const ix = Math.max(0, Math.min(MW - 1, Math.round(lx)));
            const iy = Math.max(0, Math.min(MH - 1, Math.round(ly)));
            const idx = iy * MW + ix;
            let d = mask.dist[idx];
            let nx = mask.gx[idx];
            let ny = mask.gy[idx];

            // Nếu ở NGOÀI bounding box mask theo trục, cộng thêm phần "khoảng cách
            // ngoài mask" bằng cách so với cạnh gần nhất — để có gradient mượt ở
            // các góc xa (đỉnh mask), tránh giật.
            let ex = 0, ey = 0;
            if (lx < 0) ex = lx;
            else if (lx > MW - 1) ex = lx - (MW - 1);
            if (ly < 0) ey = ly;
            else if (ly > MH - 1) ey = ly - (MH - 1);
            if (ex !== 0 || ey !== 0) {
              const extra = Math.hypot(ex, ey);
              d += extra;
              // Ưu tiên hướng ra khỏi khung nếu ta đang thật sự ở ngoài
              const gLen = Math.hypot(nx, ny);
              if (gLen < 0.01) {
                const el = extra || 1;
                nx = ex / el; ny = ey / el;
              }
            }

            if (d < INFLUENCE) {
              const falloff = 1 - d / INFLUENCE;
              // Nếu bông ở TRONG silhouette (d = 0), đẩy mạnh ra theo vận tốc bông
              if (d < 0.5) {
                const vmag = Math.hypot(f.vx, f.vy) || 1;
                nx = -f.vx / vmag; ny = -f.vy / vmag;
              }
              const pushMag = 1400 * falloff * falloff / f.mass;
              ax += nx * pushMag;
              ay += ny * pushMag;

              // Truyền động lượng từ vận tốc chuột
              const dot = cvx * nx + cvy * ny;
              if (dot > 0) {
                const impMag = (dot * falloff) / f.mass;
                f.vx += cvx * impMag * 0.02;
                f.vy += cvy * impMag * 0.02;
              }

              // Xoáy nhẹ perpendicular
              const swirl = 70 * falloff / f.mass;
              ax += -ny * swirl;
              ay +=  nx * swirl;

              // Spark khi va chạm mạnh (gần silhouette + chuột nhanh)
              if (!f._hit && d < INFLUENCE * 0.35 && cSpeed > 350) {
                f._hit = 1;
                const n = 4 + Math.floor(Math.random() * 3);
                for (let k = 0; k < n; k++) {
                  const ang = Math.atan2(ny, nx) + (Math.random() - 0.5) * 1.2;
                  const sp = 80 + Math.random() * 160;
                  sparksRef.current.push({
                    x: f.x, y: f.y,
                    vx: Math.cos(ang) * sp,
                    vy: Math.sin(ang) * sp - 30,
                    life: 0,
                    ttl: 0.55 + Math.random() * 0.35,
                    hue: 285 + Math.random() * 60,
                    r: 1.2 + Math.random() * 1.4,
                  });
                }
              }
            } else if (f._hit && d > INFLUENCE * 1.5) {
              f._hit = 0;
            }
          } else if (f._hit) {
            f._hit = 0;
          }
        }

        f.vx += ax * dt;
        f.vy += ay * dt;

        const drag = Math.pow(0.985, dt * 60);
        f.vx *= drag;

        const vmax = 900;
        const vmag = Math.hypot(f.vx, f.vy);
        if (vmag > vmax) {
          f.vx = (f.vx / vmag) * vmax;
          f.vy = (f.vy / vmag) * vmax;
        }

        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.rot += f.vr * dt;

        if (f.y - f.r > s.h) {
          if (enabledRef.current) {
            Object.assign(f, makeFlake(s.w, true));
          } else {
            flakesRef.current.splice(i, 1);
            continue;
          }
        }
        if (f.x < -30) f.x = s.w + 20;
        if (f.x > s.w + 30) f.x = -20;

        const a = f.alpha * (0.8 + 0.2 * Math.sin(s.t * f.twinkle + f.phase));

        if (f.depth > 0.6) {
          const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 3);
          g.addColorStop(0, `rgba(255,255,255,${a * 0.5})`);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r * 3, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = `rgba(255,255,255,${a})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }

      for (let i = sparksRef.current.length - 1; i >= 0; i--) {
        const sp = sparksRef.current[i];
        sp.life += dt;
        if (sp.life >= sp.ttl) { sparksRef.current.splice(i, 1); continue; }
        sp.vy += 140 * dt;
        sp.vx *= 0.98;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        const p = 1 - sp.life / sp.ttl;
        const alpha = Math.max(0, p);
        const rad = sp.r * (0.6 + p * 0.8);
        const g = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, rad * 4);
        g.addColorStop(0, `hsla(${sp.hue}, 95%, 78%, ${alpha})`);
        g.addColorStop(0.5, `hsla(${sp.hue}, 95%, 62%, ${alpha * 0.4})`);
        g.addColorStop(1, 'hsla(0,0%,100%,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rad * 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `hsla(${sp.hue}, 100%, 92%, ${alpha})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!enabledRef.current && flakesRef.current.length === 0 && sparksRef.current.length === 0) {
        cancelAnimationFrame(rafRef.current);
        setMounted(false);
        return;
      }

      if (!reduced) rafRef.current = requestAnimationFrame(draw);
    };

    resize();
    window.addEventListener('resize', resize);

    const onVis = () => {
      if (document.hidden) {
        cancelAnimationFrame(rafRef.current);
      } else {
        last = performance.now();
        rafRef.current = requestAnimationFrame(draw);
      }
    };
    document.addEventListener('visibilitychange', onVis);

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [mounted]);

  if (!mounted) return null;
  // Portal to <body> để `position: fixed` không bao giờ bị vỡ bởi ancestor
  // có `transform` / `filter` / `perspective` (khi đó fixed sẽ bám theo
  // ancestor thay vì viewport, làm tuyết bị "lệch" khi cuộn trang).
  if (typeof document === 'undefined') return null;
  return createPortal(
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 9998,
        // Tạo stacking context riêng, tách khỏi mọi transform ancestor
        contain: 'strict',
        willChange: 'transform',
      }}
    />,
    document.body
  );
};

export default Snow;
