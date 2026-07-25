import React, { useEffect, useRef, useState, useCallback } from "react";
import "./IntroOverlay.css";

const SESSION_KEY = "introShown.v1";
const VIDEO_SRC = "/intro.mp4";
const FADE_MS = 1100;
const FADE_PREP_MS = 80;
const FADE_FALLBACK_MS = 1100; // safety > FADE_MS

/**
 * IntroOverlay — FIX: ổn định callback prop bằng ref để tránh cleanup của effect
 * chính chạy giữa lúc video đang phát (nguyên nhân gây "1-2 frame rồi đen").
 * - Effect chính chỉ phụ thuộc [show], KHÔNG phụ thuộc onDone/onFadeStart.
 * - Teardown video (pause + remove src + load) chỉ chạy khi component thực sự
 *   unmount (effect riêng với deps rỗng).
 * - Giữ nguyên UI, animation, timings, cảm giác intro.
 */
const IntroOverlay = ({ onDone, onFadeStart }) => {
  const [show, setShow] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_KEY) !== "1";
    } catch {
      return true;
    }
  });
  const [fading, setFading] = useState(false);
  const [ready, setReady] = useState(false);
  const [muted, setMuted] = useState(true);
  const [hint, setHint] = useState(true);

  const videoRef = useRef(null);
  const overlayRef = useRef(null);
  const doneRef = useRef(false);
  const safetyRef = useRef(null);
  const fadeFallbackRef = useRef(null);
  const fadeStartedRef = useRef(false);
  const fadeCompletedRef = useRef(false);

  // Giữ callback qua ref để identity thay đổi ở parent không làm effect re-run.
  const onDoneRef = useRef(onDone);
  const onFadeStartRef = useRef(onFadeStart);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);
  useEffect(() => {
    onFadeStartRef.current = onFadeStart;
  }, [onFadeStart]);

  const completeFade = useCallback(() => {
    if (fadeCompletedRef.current) return;
    fadeCompletedRef.current = true;
    if (fadeFallbackRef.current) {
      clearTimeout(fadeFallbackRef.current);
      fadeFallbackRef.current = null;
    }
    setShow(false);
    try {
      onDoneRef.current?.();
    } catch {}
  }, []);

  const startFade = useCallback(() => {
    if (fadeStartedRef.current) return;
    fadeStartedRef.current = true;
    try {
      onFadeStartRef.current?.();
    } catch {}
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setFading(true);
        fadeFallbackRef.current = setTimeout(completeFade, FADE_FALLBACK_MS);
      });
    });
  }, [completeFade]);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    startFade();
  }, [startFade]);

  const handleOverlayTransitionEnd = useCallback(
    (e) => {
      if (e.target !== overlayRef.current) return;
      if (e.propertyName !== "opacity") return;
      if (!fading) return;
      completeFade();
    },
    [fading, completeFade],
  );

  // Preload video
  useEffect(() => {
    if (!show) return;
    let link = document.querySelector("link[data-intro-preload]");
    let created = false;
    if (!link) {
      link = document.createElement("link");
      link.rel = "preload";
      link.as = "video";
      link.href = VIDEO_SRC;
      link.type = "video/mp4";
      link.setAttribute("fetchpriority", "high");
      link.setAttribute("data-intro-preload", "1");
      document.head.appendChild(link);
      created = true;
    }
    return () => {
      if (created && link && link.parentNode) {
        try {
          link.parentNode.removeChild(link);
        } catch {}
      }
    };
  }, [show]);

  // Effect chính điều khiển video — deps chỉ [show], tuyệt đối KHÔNG phụ thuộc
  // callback prop để tránh cleanup pause/removeAttribute chạy giữa lúc phát.
  useEffect(() => {
    if (!show) return;
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {}

    const v = videoRef.current;
    if (!v) return;

    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;

    let started = false;
    let autoFadeRaf = 0;

    const checkAutoFade = () => {
      if (fadeStartedRef.current) return true;
      const dur = v.duration;
      if (!isFinite(dur) || dur <= 0) return false;
      const remainMs = (dur - v.currentTime) * 1000;
      if (remainMs <= FADE_MS + FADE_PREP_MS) {
        doneRef.current = true;
        startFade();
        return true;
      }
      return false;
    };

    const monitorAutoFade = () => {
      autoFadeRaf = 0;
      if (checkAutoFade()) return;
      if (!v.ended && !v.paused) {
        autoFadeRaf = requestAnimationFrame(monitorAutoFade);
      }
    };

    const startAutoFadeMonitor = () => {
      if (!autoFadeRaf) autoFadeRaf = requestAnimationFrame(monitorAutoFade);
    };

    const tryStart = () => {
      if (started) return;
      if (v.readyState < 3) return;
      started = true;
      setReady(true);
      const p = v.play();
      if (p && p.catch) p.catch(() => finish());
      startAutoFadeMonitor();
    };

    const onTimeUpdate = () => {
      checkAutoFade();
      startAutoFadeMonitor();
    };

    const onEnded = () => {
      if (!fadeStartedRef.current) {
        doneRef.current = true;
        startFade();
      }
    };

    const listenerOpts = { passive: true };
    v.addEventListener("canplaythrough", tryStart, listenerOpts);
    v.addEventListener("canplay", tryStart, listenerOpts);
    v.addEventListener("loadeddata", tryStart, listenerOpts);
    v.addEventListener("timeupdate", onTimeUpdate, listenerOpts);
    v.addEventListener("ended", onEnded, listenerOpts);

    if (v.readyState >= 3) tryStart();

    const hintTimer = setTimeout(() => setHint(false), 3200);
    const forceTimer = setTimeout(() => {
      if (!started) {
        started = true;
        setReady(true);
        const p = v.play();
        if (p && p.catch) p.catch(() => finish());
        startAutoFadeMonitor();
      }
    }, 6000);
    safetyRef.current = setTimeout(() => finish(), 30000);

    return () => {
      v.removeEventListener("canplaythrough", tryStart);
      v.removeEventListener("canplay", tryStart);
      v.removeEventListener("loadeddata", tryStart);
      v.removeEventListener("timeupdate", onTimeUpdate);
      v.removeEventListener("ended", onEnded);
      clearTimeout(hintTimer);
      clearTimeout(forceTimer);
      clearTimeout(safetyRef.current);
      if (autoFadeRaf) cancelAnimationFrame(autoFadeRaf);
      // CHÚ Ý: KHÔNG pause / removeAttribute('src') / load() ở đây.
      // Teardown video được xử lý ở effect unmount riêng bên dưới để tránh
      // race khi effect này lỡ bị re-run (StrictMode dev, v.v.).
    };
  }, [show, finish, startFade]);

  // Teardown video CHỈ khi component thực sự unmount.
  useEffect(() => {
    return () => {
      const v = videoRef.current;
      if (fadeFallbackRef.current) {
        clearTimeout(fadeFallbackRef.current);
        fadeFallbackRef.current = null;
      }
      if (!v) return;
      try {
        v.pause();
      } catch {}
      try {
        v.removeAttribute("src");
        v.load();
      } catch {}
    };
  }, []);

  const toggleSound = useCallback(
    (e) => {
      e.stopPropagation();
      const v = videoRef.current;
      if (!v) return;
      const next = !muted;
      v.muted = next;
      if (!next) {
        v.volume = 0.9;
        const p = v.play();
        if (p && p.catch) p.catch(() => {});
      }
      setMuted(next);
    },
    [muted],
  );

  const handleContentAnimationEnd = useCallback((e) => {
    const el = e.target;
    if (!el || !el.style) return;
    if (e.animationName === "introFadeInUp") {
      el.style.willChange = "auto";
    }
  }, []);

  // Chỉ nhận phím "hợp lệ" để tránh finish nhầm khi user gõ Tab/Shift…
  const handleKeyDown = useCallback(
    (e) => {
      if (
        e.key === "Enter" ||
        e.key === " " ||
        e.key === "Spacebar" ||
        e.key === "Escape"
      ) {
        e.preventDefault();
        finish();
      }
    },
    [finish],
  );

  if (!show) return null;

  return (
    <div
      ref={overlayRef}
      className={`intro-overlay ${fading ? "is-fading" : ""} ${ready ? "is-ready" : ""}`}
      aria-label="Intro"
      role="button"
      tabIndex={0}
      onClick={finish}
      onKeyDown={handleKeyDown}
      onTransitionEnd={handleOverlayTransitionEnd}
    >
      <video
        ref={videoRef}
        className="intro-overlay__video"
        src={VIDEO_SRC}
        playsInline
        autoPlay
        muted
        preload="auto"
        disableRemotePlayback
        onError={finish}
      />

      <div className="intro-overlay__scrim" aria-hidden="true" />

      <div
        className="intro-overlay__content"
        onClick={(e) => e.stopPropagation()}
        onAnimationEnd={handleContentAnimationEnd}
      >
        <div className="intro-overlay__logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="1em" height="1em">
            <path
              fill="currentColor"
              d="M6 10V8a6 6 0 1 1 12 0v2h1a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h1Zm2 0h8V8a4 4 0 0 0-8 0v2Zm4 4a2 2 0 0 0-1 3.73V19a1 1 0 0 0 2 0v-1.27A2 2 0 0 0 12 14Z"
            />
          </svg>
        </div>

        <h1 className="intro-overlay__title">Manage Account VIP</h1>
        <p className="intro-overlay__sub">
          Trung tâm quản lý tài khoản &amp; dịch vụ
        </p>

        {hint && (
          <div className="intro-overlay__cta" onClick={finish}>
            <span className="intro-spinner" aria-hidden="true" />
            <span>Nhấn để bỏ qua</span>
          </div>
        )}
      </div>

      <button
        type="button"
        className="intro-overlay__sound"
        onClick={toggleSound}
        aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
      >
        {muted ? "🔇" : "🔊"}
      </button>
    </div>
  );
};

export default IntroOverlay;