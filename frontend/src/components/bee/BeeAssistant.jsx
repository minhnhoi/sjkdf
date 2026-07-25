/**
 * BeeAssistant — 2 chế độ:
 *   - Mặc định (pinned=false): con ong pixel 🐝 BAY LƯỢN tự do quanh màn hình.
 *     Click vào ong → mở panel BeeTalk (pin=true).
 *   - Panel BeeTalk (pinned=true): overlay chat full màn, có 2 nút ở header:
 *       • Ẩn (EyeOff) → setVisible(false): con ong biến mất khỏi map,
 *         topbar hiện icon ong nhỏ để bật lại.
 *       • ✕     → unpin: đóng panel, quay lại con ong bay.
 *
 * Backend: POST /api/bee/chat — tự failover, không lộ lỗi quota lên UI.
 */
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { FiSend, FiEdit3, FiSearch, FiPlus, FiSun, FiVolume2, FiVolumeX, FiMoreHorizontal, FiTrash2, FiX, FiEyeOff } from 'react-icons/fi';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useLanguage } from '../../context/LanguageContext';
import { useBee } from '../../context/BeeContext';
import { chatWithBee } from '../../api/bee';
import './beeAssistant.css';

const BEE_IMG = '/bee-pixel.png';
const BEE_FLY_GIF = '/bee-fly.gif';

const DICT = {
  vi: { title: 'BeeTalk', tagline: 'trợ lý nhỏ của bạn 💛', searchPh: 'Tìm kiếm hội thoại...',
        history: 'Lịch sử hội thoại', newChat: 'Cuộc trò chuyện mới', online: 'Bee đang online',
        subtitle: 'Luôn sẵn sàng hỗ trợ bạn!', placeholder: 'Nhập tin nhắn của bạn...',
        greeting: 'Xin chào! 🐝\nMình là Bee, trợ lý nhỏ của bạn.\nBạn cần mình giúp gì hôm nay nè?',
        thinking: 'Bee đang suy nghĩ...', empty: 'Chưa có hội thoại nào.', deleteConfirm: 'Xoá hội thoại này?',
        hide: 'Ẩn Bee', close: 'Đóng panel', tooltip: 'Bấm để mở BeeTalk 🐝' },
  en: { title: 'BeeTalk', tagline: 'your little helper 💛', searchPh: 'Search conversations...',
        history: 'History', newChat: 'New chat', online: 'Bee is online',
        subtitle: 'Always here to help!', placeholder: 'Type your message...',
        greeting: "Hello! 🐝\nI'm Bee, your little assistant.\nHow can I help you today?",
        thinking: 'Bee is thinking...', empty: 'No conversations yet.', deleteConfirm: 'Delete this chat?',
        hide: 'Hide Bee', close: 'Close panel', tooltip: 'Click to open BeeTalk 🐝' },
};

const useT = () => {
  const { language } = useLanguage() || {};
  return DICT[language] || DICT.vi;
};

const STORAGE = 'bee.threads.v1';
const loadThreads = () => { try { return JSON.parse(localStorage.getItem(STORAGE) || '[]'); } catch { return []; } };
const saveThreads = (t) => { try { localStorage.setItem(STORAGE, JSON.stringify(t)); } catch { /* noop */ } };
const uid = () => Math.random().toString(36).slice(2, 10);
const now = () => Date.now();
const fmtTime = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const fmtRel = (ts) => {
  const d = (Date.now() - ts) / 86400000;
  if (d < 1) return fmtTime(ts);
  if (d < 2) return 'Hôm qua';
  return `${Math.floor(d)} ngày trước`;
};

// ---------- Hook con ong bay tự do ----------
// Toạ độ posRef.x/y là TOẠ ĐỘ TÀI LIỆU (document space), không phải viewport.
// → Con ong bay được ở bất kỳ đâu từ đầu đến cuối trang.
// → Khi user cuộn chuột, nếu ong đang ngoài khung hình thì "đuổi theo" vào khung
//   hình rồi mới bay tự do trở lại.
const BEE_SIZE = 180;
const getDocH = () => {
  const d = document.documentElement;
  const b = document.body;
  return Math.max(
    d?.scrollHeight || 0,
    b?.scrollHeight || 0,
    d?.offsetHeight || 0,
    b?.offsetHeight || 0,
    window.innerHeight || 0,
  );
};
const useFreeFlight = (enabled) => {
  // Vị trí + vận tốc (document-space cho y).
  const posRef = useRef({ x: 120, y: 140, vx: 0, vy: 0, flip: false });
  // Waypoint hiện tại con ong đang bay tới (document-space).
  const targetRef = useRef({ x: 200, y: 200, until: 0 });
  // Chuyến "đi dạo" ra ngoài viewport.
  const excursionRef = useRef({ active: false, until: 0, returning: false });
  const chasingRef = useRef(false);
  const [, force] = useState(0);
  const rafRef = useRef(null);
  const draggingRef = useRef(false);
  const pausedRef = useRef(false);

  useEffect(() => {
    if (!enabled) return undefined;
    const w = window.innerWidth || 1024;
    const h = window.innerHeight || 768;
    posRef.current = {
      x: Math.random() * (w - 200) + 50,
      y: (window.scrollY || 0) + Math.random() * (h - 300) + 80,
      vx: 0, vy: 0, flip: false,
    };
    targetRef.current = { x: posRef.current.x, y: posRef.current.y, until: 0 };

    // Chọn 1 waypoint mới trong viewport (hoặc ngoài viewport khi đi dạo).
    const pickTarget = (opts = {}) => {
      const vw = window.innerWidth || 1024;
      const vh = window.innerHeight || 768;
      const sy = window.scrollY || 0;
      const pad = 40;
      let minX = pad, maxX = vw - BEE_SIZE - pad;
      let minY = sy + pad, maxY = sy + vh - BEE_SIZE - pad;
      if (opts.outside) {
        // Bay ra ngoài viewport một chút (trên/dưới/trái/phải).
        const side = Math.floor(Math.random() * 4);
        const extra = 60 + Math.random() * 120;
        if (side === 0) { // trên
          minY = sy - extra - BEE_SIZE * 0.6; maxY = sy - 20;
        } else if (side === 1) { // dưới
          minY = sy + vh + 20; maxY = sy + vh + extra;
        } else if (side === 2) { // trái
          minX = -extra; maxX = -10;
        } else { // phải
          minX = vw - BEE_SIZE + 10; maxX = vw - BEE_SIZE + extra;
        }
      }
      const tx = minX + Math.random() * Math.max(1, maxX - minX);
      const ty = minY + Math.random() * Math.max(1, maxY - minY);
      const dur = 1200 + Math.random() * 1800; // 1.2s - 3s giữa các waypoint
      targetRef.current = { x: tx, y: ty, until: Date.now() + dur };
    };
    pickTarget();

    const onScroll = () => {
      const p = posRef.current;
      const sy = window.scrollY || 0;
      const vh = window.innerHeight || 768;
      if (p.y < sy - 80 || p.y > sy + vh - BEE_SIZE + 80) {
        chasingRef.current = true;
        excursionRef.current = { active: false, until: 0, returning: false };
        pickTarget();
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    let phase = Math.random() * Math.PI * 2;
    let lastExcursionAt = Date.now();

    const loop = () => {
      if (!draggingRef.current && !pausedRef.current) {
        const p = posRef.current;
        const vw = window.innerWidth || 1024;
        const vh = window.innerHeight || 768;
        const sy = window.scrollY || 0;
        const nowMs = Date.now();
        phase += 0.03 + Math.random() * 0.01;

        // Khởi tạo một chuyến đi dạo ra ngoài viewport (giãn cách ~12-25s).
        if (!chasingRef.current
            && !excursionRef.current.active
            && nowMs - lastExcursionAt > 12000
            && Math.random() < 0.006) {
          excursionRef.current = {
            active: true,
            until: nowMs + 2000 + Math.random() * 3000, // 2-5s ở ngoài
            returning: false,
          };
          lastExcursionAt = nowMs;
          pickTarget({ outside: true });
        }

        // Nếu chuyến dạo hết hạn → quay về waypoint trong viewport.
        if (excursionRef.current.active
            && !excursionRef.current.returning
            && nowMs > excursionRef.current.until) {
          excursionRef.current.returning = true;
          pickTarget();
        }

        // Đến waypoint (hoặc hết hạn) → chọn cái mới.
        const tgt = targetRef.current;
        const dxT = tgt.x - p.x;
        const dyT = tgt.y - p.y;
        const distT = Math.hypot(dxT, dyT);
        if (distT < 30 || nowMs > tgt.until) {
          if (excursionRef.current.active && excursionRef.current.returning) {
            excursionRef.current = { active: false, until: 0, returning: false };
          }
          pickTarget(excursionRef.current.active && !excursionRef.current.returning
            ? { outside: true } : {});
        }

        // Steering: gia tốc nhẹ hướng về waypoint + wobble sine để trông tự nhiên.
        const t2 = targetRef.current;
        const dx = t2.x - p.x;
        const dy = t2.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        // Ease: giảm gia tốc khi đến gần.
        const ax = (dx / d) * 0.08;
        const ay = (dy / d) * 0.08;
        p.vx += ax + Math.sin(phase * 1.3) * 0.05;
        p.vy += ay + Math.cos(phase * 0.9) * 0.05;

        // Ma sát để vận tốc không phình ra + giới hạn tốc độ tối đa.
        p.vx *= 0.94;
        p.vy *= 0.94;
        const maxV = chasingRef.current ? 4.5 : 2.2;
        const sp = Math.hypot(p.vx, p.vy);
        if (sp > maxV) { p.vx = (p.vx / sp) * maxV; p.vy = (p.vy / sp) * maxV; }

        p.x += p.vx;
        p.y += p.vy;
        p.flip = p.vx < -0.05 ? true : p.vx > 0.05 ? false : p.flip;

        // Khi đang chase (do scroll) → dùng lerp mượt hướng vào giữa viewport.
        if (chasingRef.current) {
          const targetY = sy + vh / 2 - BEE_SIZE / 2;
          const ddy = targetY - p.y;
          p.y += Math.max(-4, Math.min(4, ddy * 0.06));
          if (Math.abs(ddy) < 24) {
            chasingRef.current = false;
            pickTarget();
          }
        }

        // Clamp mềm: chỉ chặn khi ong bay quá xa document (không phải viewport)
        // để không có cảm giác "đập tường".
        const docMaxY = Math.max(vh, getDocH()) - BEE_SIZE;
        if (p.x < -120) { p.x = -120; p.vx = Math.abs(p.vx) * 0.5; }
        if (p.x > vw + 120 - BEE_SIZE) { p.x = vw + 120 - BEE_SIZE; p.vx = -Math.abs(p.vx) * 0.5; }
        if (p.y < -120) { p.y = -120; p.vy = Math.abs(p.vy) * 0.5; }
        if (p.y > docMaxY + 120) { p.y = docMaxY + 120; p.vy = -Math.abs(p.vy) * 0.5; }
      }
      force((t) => (t + 1) % 100000);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('scroll', onScroll);
    };
  }, [enabled]);

  return { posRef, draggingRef, pausedRef };
};


const BeeAssistant = () => {
  const t = useT();
  const { visible, pinned, pin, unpin, hide } = useBee();
  const [threads, setThreads] = useState(loadThreads);
  const [activeId, setActiveId] = useState(() => (loadThreads()[0]?.id) || null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [muted, setMuted] = useState(false);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);

  const { posRef, draggingRef, pausedRef } = useFreeFlight(visible && !pinned);

  useEffect(() => { pausedRef.current = pinned; }, [pinned, pausedRef]);
  useEffect(() => { saveThreads(threads); }, [threads]);

  useEffect(() => {
    if (!pinned) return;
    if (threads.length === 0) {
      const th = { id: uid(), title: 'Cuộc trò chuyện mới', updatedAt: now(),
        messages: [{ role: 'assistant', content: t.greeting, ts: now() }] };
      setThreads([th]); setActiveId(th.id);
    } else if (!activeId) {
      setActiveId(threads[0].id);
    }
  }, [pinned]); // eslint-disable-line

  const active = threads.find((th) => th.id === activeId) || null;

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [active?.messages?.length, loading]);

  useEffect(() => { if (pinned && inputRef.current) inputRef.current.focus(); }, [pinned, activeId]);

  // Khóa scroll trang khi panel BeeTalk đang mở → panel neo cứng giữa viewport.
  useEffect(() => {
    if (!pinned) return;
    const prevOverflow = document.body.style.overflow;
    const prevScrollY = window.scrollY;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      window.scrollTo(0, prevScrollY);
    };
  }, [pinned]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter((th) => (th.title + ' ' + (th.messages[th.messages.length - 1]?.content || '')).toLowerCase().includes(q));
  }, [threads, search]);

  const newThread = () => {
    const th = { id: uid(), title: 'Cuộc trò chuyện mới', updatedAt: now(),
      messages: [{ role: 'assistant', content: t.greeting, ts: now() }] };
    setThreads((prev) => [th, ...prev]);
    setActiveId(th.id);
  };

  const deleteThread = (id) => {
    if (!window.confirm(t.deleteConfirm)) return;
    setThreads((prev) => {
      const next = prev.filter((th) => th.id !== id);
      if (id === activeId) setActiveId(next[0]?.id || null);
      return next;
    });
  };

  const submit = useCallback(async () => {
    const text = input.trim();
    if (!text || loading || !active) return;
    const userMsg = { role: 'user', content: text, ts: now() };
    setThreads((prev) => prev.map((th) => th.id !== active.id ? th : {
      ...th,
      title: th.messages.filter((m) => m.role === 'user').length === 0 ? text.slice(0, 40) : th.title,
      updatedAt: now(),
      messages: [...th.messages, userMsg],
    }));
    setInput('');
    setLoading(true);
    try {
      const lang = (typeof localStorage !== 'undefined' && localStorage.getItem('language')) || 'vi';
      const history = [...active.messages, userMsg];
      const { reply } = await chatWithBee({ messages: history, language: lang });
      const botMsg = { role: 'assistant', content: reply, ts: now() };
      setThreads((prev) => prev.map((th) => th.id !== active.id ? th : {
        ...th, updatedAt: now(), messages: [...th.messages, botMsg],
      }));
    } catch (e) {
      const msg = e?.response?.data?.message
        || 'Ong đang bận xíu 🐝, bạn thử gửi lại sau vài giây nha!';
      setThreads((prev) => prev.map((th) => th.id !== active.id ? th : {
        ...th, updatedAt: now(),
        messages: [...th.messages, { role: 'assistant', content: msg, ts: now() }],
      }));
    } finally { setLoading(false); }
  }, [input, loading, active]);

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
  };

  // ---- Drag / click cho con ong bay ----
  const dragState = useRef(null);
  const onPointerDown = (e) => {
    dragState.current = {
      startX: e.clientX, startY: e.clientY,
      origX: posRef.current.x, origY: posRef.current.y,
      moved: false, t: Date.now(),
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    const d = dragState.current; if (!d) return;
    const dx = e.clientX - d.startX, dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) > 6) { d.moved = true; draggingRef.current = true; }
    if (d.moved) {
      const docH = Math.max(
        document.documentElement.scrollHeight,
        document.body.scrollHeight,
        window.innerHeight || 0,
      );
      posRef.current.x = Math.max(0, Math.min((window.innerWidth || 1024) - BEE_SIZE, d.origX + dx));
      posRef.current.y = Math.max(0, Math.min(docH - BEE_SIZE, d.origY + dy));
    }
  };
  const onPointerUp = (e) => {
    const d = dragState.current; dragState.current = null; draggingRef.current = false;
    if (!d) return;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    if (!d.moved && Date.now() - d.t < 500) pin();
  };

  if (!visible) return null;

  // ---- Chưa ghim: con ong pixel bay tự do (portal ra body, toạ độ document) ----
  if (!pinned) {
    const { x, y, flip } = posRef.current;
    return createPortal(
      <div
        className="bee-floater bee-floater--pixel"
        style={{ transform: `translate3d(${x}px, ${y}px, 0) scaleX(${flip ? 1 : -1})` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        title={t.tooltip}
        role="button"
        aria-label={t.tooltip}
      >
        <img src={BEE_FLY_GIF} alt="Bee assistant" draggable={false} />
        <span className="bee-hint" style={{ transform: `scaleX(${flip ? 1 : -1})` }}>
          {t.tooltip}
        </span>
      </div>,
      document.body,
    );
  }


  // ---- Đã ghim: panel BeeTalk (portal ra document.body để cố định trong viewport, không bị ảnh hưởng bởi scroll/transform của cha) ----
  return createPortal(
    <div className="beetalk-overlay" role="dialog" aria-label="Bee Assistant">
      <div className="beetalk-frame">
        {/* SIDEBAR */}
        <aside className="beetalk-side">
          <div className="beetalk-side__head">
            <div className="beetalk-brand">
              <img src={BEE_IMG} alt="Bee" className="beetalk-brand__img" />
              <div>
                <div className="beetalk-brand__name">Bee<span>Talk</span></div>
                <div className="beetalk-brand__tag">{t.tagline}</div>
              </div>
            </div>
            <button className="beetalk-iconbtn" onClick={newThread} title={t.newChat}><FiEdit3 /></button>
          </div>

          <div className="beetalk-search">
            <FiSearch />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.searchPh} />
          </div>

          <div className="beetalk-side__label">🕘 {t.history}</div>

          <div className="beetalk-threads">
            {filtered.length === 0 && <div className="beetalk-empty">{t.empty}</div>}
            {filtered.map((th) => {
              const last = th.messages[th.messages.length - 1];
              const isActive = th.id === activeId;
              return (
                <div key={th.id} className={`beetalk-thread ${isActive ? 'is-active' : ''}`} onClick={() => setActiveId(th.id)}>
                  <img src={BEE_IMG} alt="" className="beetalk-thread__avatar" />
                  <div className="beetalk-thread__body">
                    <div className="beetalk-thread__row">
                      <div className="beetalk-thread__title">{th.title}</div>
                      <div className="beetalk-thread__time">{fmtRel(th.updatedAt)}</div>
                    </div>
                    <div className="beetalk-thread__last">
                      Bee: {(last?.content || '').replace(/\n/g, ' ').slice(0, 40)}
                      {(last?.content?.length || 0) > 40 ? '…' : ''}
                    </div>
                  </div>
                  <button className="beetalk-thread__del" title="Xoá" onClick={(e) => { e.stopPropagation(); deleteThread(th.id); }}>
                    <FiTrash2 />
                  </button>
                </div>
              );
            })}
          </div>

          <button className="beetalk-newchat" onClick={newThread}>
            <FiPlus /> {t.newChat}
          </button>
        </aside>

        {/* CHAT */}
        <main className="beetalk-main">
          <header className="beetalk-header">
            <div>
              <div className="beetalk-header__title">
                <span className="beetalk-dot" /> {t.online}
              </div>
              <div className="beetalk-header__sub">{t.subtitle}</div>
            </div>
            <div className="beetalk-header__actions">
              <button className="beetalk-iconbtn" title="Theme"><FiSun /></button>
              <button className="beetalk-iconbtn" onClick={() => setMuted((m) => !m)} title={muted ? 'Bật âm' : 'Tắt âm'}>
                {muted ? <FiVolumeX /> : <FiVolume2 />}
              </button>
              <button className="beetalk-iconbtn" title="More"><FiMoreHorizontal /></button>
              <button
                className="beetalk-iconbtn beetalk-iconbtn--hide"
                onClick={hide}
                title={t.hide}
                aria-label={t.hide}
              >
                <FiEyeOff />
              </button>
              <button
                className="beetalk-iconbtn beetalk-iconbtn--close"
                onClick={unpin}
                title={t.close}
                aria-label={t.close}
              >
                <FiX />
              </button>
            </div>
          </header>

          <div className="beetalk-canvas" ref={scrollRef}>
            {(!active || active.messages.length <= 1) && (
              <div className="beetalk-hero">
                <img src={BEE_IMG} alt="Bee hero" />
              </div>
            )}
            {active?.messages.map((m, i) => (
              <div key={i} className={`beetalk-msg beetalk-msg--${m.role}`}>
                {m.role === 'assistant' && <img src={BEE_IMG} alt="" className="beetalk-msg__avatar" />}
                <div className="beetalk-bubble">
                  {m.role === 'assistant' ? (
                    <div className="beetalk-md">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          a: (props) => <a {...props} target="_blank" rel="noopener noreferrer" />,
                        }}
                      >
                        {m.content}
                      </ReactMarkdown>
                    </div>
                  ) : (
                    m.content.split('\n').map((line, k) => (<div key={k}>{line || '\u00a0'}</div>))
                  )}
                  <div className="beetalk-time">{fmtTime(m.ts)}</div>
                </div>
              </div>
            ))}
            {loading && (
              <div className="beetalk-msg beetalk-msg--assistant">
                <img src={BEE_IMG} alt="" className="beetalk-msg__avatar" />
                <div className="beetalk-bubble beetalk-bubble--typing">
                  <span /><span /><span />
                </div>
              </div>
            )}
          </div>

          <footer className="beetalk-footer">
            <input
              ref={inputRef}
              className="beetalk-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={t.placeholder}
              maxLength={2000}
              disabled={loading}
            />
            <button className="beetalk-send" onClick={submit} disabled={loading || !input.trim()} title="Gửi">
              <FiSend />
            </button>
          </footer>
        </main>
      </div>
    </div>,
    document.body
  );
};

export default BeeAssistant;
