import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { useAuth } from './AuthContext';
import api from '../api/axios';

const MusicContext = createContext(null);

const STORAGE_KEY = 'musicPlayer.v3';
const LEGACY_KEY = 'musicPlayer.v2';

/* ==== Default category tree ==== */
const DEFAULT_CATEGORIES = [
  { id: 'cat_youtube', name: 'YouTube', children: [] },
  { id: 'cat_tiktok', name: 'TikTok', children: [] },
  { id: 'cat_other', name: 'Khác', children: [] },
];

const loadState = () => {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch { return null; }
};

/* ==== Category tree helpers ==== */
const walkTree = (nodes, visitor, parent = null) => {
  for (const n of nodes) {
    visitor(n, parent);
    if (n.children?.length) walkTree(n.children, visitor, n);
  }
};
const findNode = (nodes, id) => {
  for (const n of nodes) {
    if (n.id === id) return n;
    const f = n.children?.length ? findNode(n.children, id) : null;
    if (f) return f;
  }
  return null;
};
const collectDescendantIds = (node) => {
  const ids = [node.id];
  if (node.children?.length) for (const c of node.children) ids.push(...collectDescendantIds(c));
  return ids;
};
const removeNodeById = (nodes, id) => nodes
  .filter(n => n.id !== id)
  .map(n => ({ ...n, children: n.children?.length ? removeNodeById(n.children, id) : [] }));
const addChildToNode = (nodes, parentId, child) => {
  if (parentId == null) return [...nodes, child];
  return nodes.map(n => {
    if (n.id === parentId) return { ...n, children: [...(n.children || []), child] };
    return { ...n, children: n.children?.length ? addChildToNode(n.children, parentId, child) : [] };
  });
};
const renameNodeById = (nodes, id, name) => nodes.map(n => {
  if (n.id === id) return { ...n, name };
  return { ...n, children: n.children?.length ? renameNodeById(n.children, id, name) : [] };
});

/* ==== URL detection ==== */
const isDirectAudio = (url) => /\.(mp3|m4a|aac|ogg|oga|wav|flac|webm)(\?.*)?$/i.test(url);

const parseYouTube = (url) => {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') return u.pathname.slice(1).split('/')[0] || null;
    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      if (u.pathname === '/watch') return u.searchParams.get('v');
      const m = u.pathname.match(/^\/(shorts|embed|v)\/([^/?#]+)/);
      if (m) return m[2];
    }
    return null;
  } catch { return null; }
};

const parseTikTok = (url) => {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    if (!/tiktok\.com$/.test(host) && host !== 'vm.tiktok.com' && host !== 'vt.tiktok.com') return null;
    const m = u.pathname.match(/\/video\/(\d+)/);
    if (m) return { id: m[1], full: url };
    return { id: null, full: url };
  } catch { return null; }
};

const parseSoundCloud = (url) => {
  try {
    const u = new URL(url);
    if (!/(^|\.)soundcloud\.com$/.test(u.hostname)) return null;
    return url;
  } catch { return null; }
};

const detectKind = (url) => {
  if (parseYouTube(url)) return 'youtube';
  if (parseTikTok(url)) return 'tiktok';
  if (parseSoundCloud(url)) return 'soundcloud';
  if (isDirectAudio(url)) return 'audio';
  return 'unknown';
};

const oEmbedCheck = async (kind, url) => {
  try {
    let api = null;
    if (kind === 'youtube') api = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
    else if (kind === 'tiktok') api = `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`;
    else if (kind === 'soundcloud') api = `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(url)}`;
    if (!api) return null;
    const res = await fetch(api);
    if (!res.ok) return null;
    const data = await res.json();
    // Cho TikTok: lấy video id từ embed_product_id hoặc từ html (tiện cho link vm.tiktok.com/vt.tiktok.com)
    let tiktokId = null;
    if (kind === 'tiktok') {
      tiktokId = data.embed_product_id || null;
      if (!tiktokId && typeof data.html === 'string') {
        const m = data.html.match(/data-video-id="(\d+)"/)
              || data.html.match(/\/video\/(\d+)/)
              || data.html.match(/cite="[^"]*\/video\/(\d+)/);
        if (m) tiktokId = m[1];
      }
      if (!tiktokId && typeof data.thumbnail_url === 'string') {
        const m = data.thumbnail_url.match(/\/(\d{6,})[^/]*\.(?:jpe?g|png|webp)/i);
        if (m) tiktokId = m[1];
      }
    }
    return { title: data.title || null, thumbnail: data.thumbnail_url || null, tiktokId };
  } catch { return null; }
};

/* ==== TikTok audio resolver ====
   Dùng tikwm.com (public, có CORS) để lấy trực tiếp URL MP3 từ link TikTok.
   Trả về { audioSrc, thumbnail, title, duration } hoặc null nếu fail. */
const resolveTikTokAudio = async (url) => {
  try {
    const res = await fetch(`https://tikwm.com/api/?url=${encodeURIComponent(url)}&hd=0`, {
      method: 'GET',
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json || json.code !== 0 || !json.data) return null;
    const d = json.data;
    const videoUrl = d.play || d.hdplay || d.wmplay || null;
    // Ưu tiên audio track từ chính file video của TikTok — luôn có tiếng và
    // đảm bảo đồng bộ hoàn hảo với video hiển thị (cùng 1 URL).
    // `d.music` thường là "original sound" và ở nhiều clip lại rỗng / bị chặn CORS,
    // gây hiện tượng "video chạy nhưng không có âm thanh". Dùng làm fallback.
    const audioUrl = videoUrl || d.music || null;
    if (!audioUrl) return null;
    return {
      audioSrc: audioUrl,
      videoSrc: videoUrl,
      thumbnail: d.cover || d.origin_cover || d.ai_dynamic_cover || null,
      title: d.title || null,
      duration: typeof d.duration === 'number' ? d.duration : null,
    };
  } catch { return null; }
};





/* ==== YouTube IFrame API ==== */
let ytApiPromise = null;
const loadYouTubeAPI = () => {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prev === 'function') { try { prev(); } catch {} }
      resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  });
  return ytApiPromise;
};

const genId = (p = 'p') => p + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);

export const MusicProvider = ({ children }) => {
  // Không đọc localStorage nữa — mọi playlist đều lấy từ server theo scope
  // (lobby cho khách chưa đăng nhập, personal cho từng user).
  const initial = {};
  const auth = (() => { try { return useAuth() || {}; } catch { return {}; } })();
  const user = auth.user || null;
  const isAdmin = !!auth.isAdmin;

  // Scope quyết định endpoint lưu/đọc và quyền chỉnh sửa.
  //  - Chưa đăng nhập                     => 'lobby' (read-only)
  //  - Đăng nhập bình thường              => 'me'    (đọc/ghi playlist cá nhân)
  //  - Admin bật "quản lý nhạc sảnh chờ"  => 'lobby' (đọc/ghi playlist sảnh chờ)
  const [adminEditLobby, setAdminEditLobby] = useState(false);
  const scope = (!user || (isAdmin && adminEditLobby)) ? 'lobby' : 'me';
  const canEdit = scope === 'lobby' ? isAdmin : !!user;

  /* Categories */
  const [categories, setCategories] = useState(
    Array.isArray(initial.categories) && initial.categories.length ? initial.categories : DEFAULT_CATEGORIES
  );

  /* Tracks – migrate legacy 'source' -> categoryId */
  const migrateTracks = (list) => (list || []).map(t => {
    let out = t;
    if (!out.categoryId) {
      const src = t.source || (t.kind === 'youtube' ? 'youtube' : t.kind === 'tiktok' ? 'tiktok' : 'other');
      out = { ...out, categoryId: src === 'youtube' ? 'cat_youtube' : src === 'tiktok' ? 'cat_tiktok' : 'cat_other' };
    }
    // Chuẩn hoá embed TikTok về /player/v1/{id} — URL chính thức hỗ trợ Embed Player API (postMessage bridge)
    if (out.kind === 'tiktok' && typeof out.embedUrl === 'string') {
      const m = out.embedUrl.match(/\/(?:embed\/v2|player\/v1|embed)\/(\d+)/);
      if (m) out = { ...out, embedUrl: `https://www.tiktok.com/player/v1/${m[1]}?music_info=1&description=0&rel=0&native_context_menu=0&closed_caption=0&autoplay=1&loop=0` };
    }
    if (!out.originalTitle) out = { ...out, originalTitle: out.name };
    // URL media TikTok lấy từ tikwm/CDN là link tạm thời. Nếu lưu lại rồi đóng/mở
    // web, link cũ rất dễ hết hạn/chặn hotlink => video còn nhưng audio mất tiếng.
    // Vì vậy khi khởi động lại chỉ giữ link TikTok gốc, audio/video sẽ resolve mới
    // ngay lúc bấm phát.
    if (out.kind === 'tiktok') {
      const { audioSrc, videoSrc, resolvedAt, ...stableTrack } = out;
      out = stableTrack;
    }
    return out;
  });


  const [tracks, setTracks] = useState(migrateTracks(initial.tracks || []));
  const [mode, setMode] = useState(initial.mode || 'sequential');
  const [volume, setVolume] = useState(typeof initial.volume === 'number' ? initial.volume : 0.7);
  const [playbackRate, setPlaybackRateState] = useState(typeof initial.playbackRate === 'number' ? initial.playbackRate : 1);
  const [currentId, setCurrentId] = useState(initial.currentId || null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  // Set of category IDs restricting playback (next/prev). null = no restriction.
  const [playbackFilterIds, setPlaybackFilterIds] = useState(null);

  const audioRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const ytPollRef = useRef(null);
  const ttIframeRef = useRef(null);
  const ttReadyRef = useRef(false);
  const ttUnmutedRef = useRef(false);
  const currentIdRef = useRef(currentId);
  useEffect(() => { currentIdRef.current = currentId; }, [currentId]);

  /* Mute state — shared cho audio / YT / TikTok */
  const [isMuted, setIsMuted] = useState(false);
  const isMutedRef = useRef(false);
  useEffect(() => { isMutedRef.current = isMuted; }, [isMuted]);

  const postTikTok = useCallback((type, value) => {
    const w = ttIframeRef.current?.contentWindow;
    if (!w) return;
    const payload = value === undefined
      ? { type, 'x-tiktok-player': true }
      : { type, value, 'x-tiktok-player': true };
    try { w.postMessage(payload, '*'); } catch {}
    try { w.postMessage(JSON.stringify(payload), '*'); } catch {}
  }, []);

  /* ==== Load & Persist qua server theo scope ==== */
  const loadedScopeRef = useRef(null);
  useEffect(() => {
    let cancelled = false;
    // Reset player khi chuyển scope
    try { audioRef.current?.pause(); } catch {}
    setIsPlaying(false);
    setProgress(0);
    setDuration(0);
    loadedScopeRef.current = null;
    (async () => {
      try {
        const url = scope === 'lobby' ? '/music/lobby' : '/music/me';
        const res = await api.get(url);
        if (cancelled) return;
        const d = res?.data?.data || {};
        setCategories(Array.isArray(d.categories) && d.categories.length ? d.categories : DEFAULT_CATEGORIES);
        setTracks(migrateTracks(Array.isArray(d.tracks) ? d.tracks : []));
        setMode(d.mode || 'sequential');
        setVolume(typeof d.volume === 'number' ? d.volume : 0.7);
        setPlaybackRateState(typeof d.playbackRate === 'number' ? d.playbackRate : 1);
        setCurrentId(d.currentId || null);
      } catch {
        if (cancelled) return;
        setCategories(DEFAULT_CATEGORIES);
        setTracks([]);
        setCurrentId(null);
      } finally {
        if (!cancelled) loadedScopeRef.current = scope;
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line
  }, [scope]);

  const saveTimerRef = useRef(null);
  useEffect(() => {
    // Chỉ lưu sau khi đã load xong đúng scope hiện tại
    if (loadedScopeRef.current !== scope) return;
    // Không cho khách hoặc user thường ghi lobby
    if (scope === 'lobby' && !isAdmin) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      const data = {
        tracks: tracks
          .map(t => {
            const saved = { ...t, src: t.persistSrc ? t.src : (t.isFile ? null : t.src) };
            if (saved.kind === 'tiktok') {
              delete saved.audioSrc;
              delete saved.videoSrc;
              delete saved.resolvedAt;
            }
            return saved;
          })
          .filter(t => t.src),
        categories, mode, volume, playbackRate, currentId,
      };
      try {
        const url = scope === 'lobby' ? '/music/lobby' : '/music/me';
        await api.put(url, { data });
      } catch {}
    }, 600);
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
  }, [tracks, categories, mode, volume, playbackRate, currentId, scope, isAdmin]);

  /* HTML5 audio + Auto-Gain (loudness normalization) */
  const audioCtxRef = useRef(null);
  const gainNodeRef = useRef(null);
  const compressorRef = useRef(null);
  const analyserRef = useRef(null);
  const autoGainRafRef = useRef(null);

  const setupAudioGraph = useCallback(() => {
    const a = audioRef.current;
    if (!a || audioCtxRef.current) return;
    // Yêu cầu CORS trước khi tạo MediaElementSource để Web Audio đọc được sample cross-origin
    // (Cloudinary, TikTok CDN, các host audio trả CORS). Nếu server không hỗ trợ CORS,
    // trình duyệt sẽ chặn tải — bắt lỗi và bỏ qua auto-gain, giữ nguyên phát bình thường.
    try { if (!a.crossOrigin) a.crossOrigin = 'anonymous'; } catch {}
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const source = ctx.createMediaElementSource(a);
      const compressor = ctx.createDynamicsCompressor();
      // Nén rộng hơn: hạ đỉnh cho nhạc to, giữ chi tiết cho nhạc nhỏ
      compressor.threshold.value = -22;
      compressor.knee.value = 24;
      compressor.ratio.value = 8;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.2;
      const gain = ctx.createGain();
      gain.gain.value = 1.0;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(compressor);
      compressor.connect(analyser);
      analyser.connect(gain);
      gain.connect(ctx.destination);
      audioCtxRef.current = ctx;
      compressorRef.current = compressor;
      gainNodeRef.current = gain;
      analyserRef.current = analyser;
    } catch (e) {
      console.warn('[AutoGain] init failed', e);
    }
  }, []);

  const startAutoGainLoop = useCallback(() => {
    if (autoGainRafRef.current) return;
    const buf = new Uint8Array(analyserRef.current?.fftSize || 1024);
    // Target loudness ~ -14 LUFS tương đương RMS ~0.2 với sóng phổ điển hình
    const TARGET_RMS = 0.2;
    const MIN_GAIN = 0.4;   // hạ mạnh cho nhạc quá to
    const MAX_GAIN = 4.0;   // đẩy cho nhạc quá nhỏ
    const tick = () => {
      const analyser = analyserRef.current;
      const gain = gainNodeRef.current;
      const ctx = audioCtxRef.current;
      if (!analyser || !gain || !ctx) { autoGainRafRef.current = null; return; }
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / buf.length);
      if (rms > 0.005) {
        let target = TARGET_RMS / rms;
        if (target < MIN_GAIN) target = MIN_GAIN;
        if (target > MAX_GAIN) target = MAX_GAIN;
        // Attack/release chậm để tránh "pumping", nghe mượt
        try { gain.gain.setTargetAtTime(target, ctx.currentTime, 0.8); } catch {}
      }
      autoGainRafRef.current = requestAnimationFrame(tick);
    };
    autoGainRafRef.current = requestAnimationFrame(tick);
  }, []);

  useEffect(() => {
    const a = new Audio();
    a.preload = 'metadata';
    // Bật CORS trước khi gán src để Web Audio (auto-gain) đọc được sample từ Cloudinary/TikTok CDN
    try { a.crossOrigin = 'anonymous'; } catch {}
    audioRef.current = a;
    a.volume = volume;
    a.playbackRate = playbackRate;
    const onTime = () => setProgress(a.currentTime || 0);
    const onDur = () => setDuration(a.duration || 0);
    const onEnd = () => nextRef.current && nextRef.current();
    const onPlay = () => {
      setIsPlaying(true);
      setupAudioGraph();
      try { audioCtxRef.current?.resume?.(); } catch {}
      startAutoGainLoop();
    };
    const onPause = () => setIsPlaying(false);
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('loadedmetadata', onDur);
    a.addEventListener('ended', onEnd);
    a.addEventListener('play', onPlay);
    a.addEventListener('pause', onPause);
    return () => {
      a.pause();
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('loadedmetadata', onDur);
      a.removeEventListener('ended', onEnd);
      a.removeEventListener('play', onPlay);
      a.removeEventListener('pause', onPause);
      if (autoGainRafRef.current) cancelAnimationFrame(autoGainRafRef.current);
      autoGainRafRef.current = null;
      try { audioCtxRef.current?.close?.(); } catch {}
      audioCtxRef.current = null;
    };
    // eslint-disable-next-line
  }, []);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
    if (ytPlayerRef.current?.setVolume) {
      try { ytPlayerRef.current.setVolume(Math.round(volume * 100)); } catch {}
    }
    if (ttReadyRef.current) postTikTok('setVolume', volume);
  }, [volume, postTikTok]);

  /* Apply mute across all engines */
  useEffect(() => {
    if (audioRef.current) {
      try { audioRef.current.muted = isMuted; } catch {}
    }
    if (ytPlayerRef.current) {
      try {
        if (isMuted) ytPlayerRef.current.mute?.();
        else ytPlayerRef.current.unMute?.();
      } catch {}
    }
    if (ttReadyRef.current) {
      if (isMuted) {
        postTikTok('mute');
      } else {
        ttUnmutedRef.current = true;
        postTikTok('unMute');
        postTikTok('setVolume', volume);
      }
    }
  }, [isMuted, postTikTok, volume]);

  const toggleMute = useCallback(() => {
    setIsMuted(m => !m);
  }, []);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = playbackRate;
    if (ytPlayerRef.current?.setPlaybackRate) {
      try { ytPlayerRef.current.setPlaybackRate(playbackRate); } catch {}
    }
    if (ttReadyRef.current) postTikTok('setPlaybackRate', playbackRate);
  }, [playbackRate, postTikTok]);

  /* TikTok Embed Player message bridge */
  useEffect(() => {
    const onMsg = (e) => {
      let d = e.data;
      if (typeof d === 'string') {
        try { d = JSON.parse(d); } catch { return; }
      }
      if (!d || typeof d !== 'object') return;
      if (!d['x-tiktok-player']) return;
      const w = ttIframeRef.current?.contentWindow;
      if (w && e.source !== w) return;
      switch (d.type) {
        case 'onPlayerReady':
        case 'onPlayerReadyForCommands': {
          ttReadyRef.current = true;
          postTikTok('setVolume', volume);
          postTikTok('setPlaybackRate', playbackRate);
          if (isMutedRef.current) {
            postTikTok('mute');
          } else {
            ttUnmutedRef.current = true;
            postTikTok('unMute');
          }
          postTikTok('play');
          setIsPlaying(true);
          break;
        }
        case 'onStateChange': {
          // TikTok Embed Player states: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering
          if (d.value === 1) setIsPlaying(true);
          else if (d.value === 2) setIsPlaying(false);
          else if (d.value === 0) {
            // ONLY advance on real "ended" — never on unstarted/buffering,
            // otherwise TikTok jumps to the next (often YouTube) track before it can play.
            setIsPlaying(false);
            if (nextRef.current) nextRef.current();
          }
          break;
        }
        case 'onCurrentTime': {
          // TikTok gửi { currentTime, duration } (object), không phải number
          const v = d.value;
          if (v && typeof v === 'object') {
            if (typeof v.currentTime === 'number') setProgress(v.currentTime);
            if (typeof v.duration === 'number' && v.duration > 0) setDuration(v.duration);
          } else if (typeof v === 'number') {
            setProgress(v);
          }
          break;
        }
        case 'onDuration':
          if (typeof d.value === 'number' && d.value > 0) setDuration(d.value);
          break;
        case 'onVolumeChange':
          // TikTok emit 0-100, chỉ dùng để đồng bộ hiển thị nếu cần (không setVolume ngược lại được)
          break;
        default: break;
      }

    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [postTikTok, volume, playbackRate]);

  const setPlaybackRate = useCallback((r) => {
    const n = Number(r);
    if (!Number.isFinite(n) || n <= 0) return;
    setPlaybackRateState(Math.min(3, Math.max(0.25, n)));
  }, []);

  const orderedTracks = React.useMemo(
    () => [...tracks].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [tracks]
  );

  /* Tự động lấy tiêu đề thật từ YouTube cho các track thiếu / bị migrate.
     Chạy 1 lần khi mount và mỗi khi danh sách track thay đổi thêm mới. */
  const ytTitleFetchedRef = useRef(new Set());
  useEffect(() => {
    const need = tracks.filter(t =>
      t.kind === 'youtube' &&
      !ytTitleFetchedRef.current.has(t.id) &&
      (!t.ytTitleFetched)
    );
    if (!need.length) return;
    let cancelled = false;
    (async () => {
      for (const t of need) {
        ytTitleFetchedRef.current.add(t.id);
        const meta = await oEmbedCheck('youtube', t.src);
        if (cancelled) return;
        if (meta && meta.title) {
          setTracks(list => list.map(x =>
            x.id === t.id
              ? { ...x, originalTitle: meta.title, ytTitleFetched: true }
              : x
          ));
        }
      }
    })();
    return () => { cancelled = true; };
  }, [tracks]);

  const nextRef = useRef(null);

  const buildEmbed = (kind, url, extraId = null) => {
    if (kind === 'youtube') {
      const id = parseYouTube(url);
      return `https://www.youtube.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1&controls=0&disablekb=1&fs=0&iv_load_policy=3`;
    }
    if (kind === 'tiktok') {
      const t = parseTikTok(url);
      const id = t?.id || extraId || null;
      if (id) {
        // /player/v1/ là Embed Player API chính thức của TikTok — hỗ trợ postMessage
        // (play / pause / mute / setVolume / seekTo) và emit onPlayerReadyForCommands.
        return `https://www.tiktok.com/player/v1/${id}?music_info=1&description=0&rel=0&native_context_menu=0&closed_caption=0&autoplay=1&loop=0`;
      }
      return null;
    }
    if (kind === 'soundcloud') {
      return `https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&auto_play=true&hide_related=true&show_comments=false&visual=false`;
    }
    return null;
  };


  const destroyYT = () => {
    if (ytPollRef.current) { clearInterval(ytPollRef.current); ytPollRef.current = null; }
    if (ytPlayerRef.current) {
      try { ytPlayerRef.current.destroy(); } catch {}
      ytPlayerRef.current = null;
    }
  };

  const playTrack = useCallback((id) => {
    const t = tracks.find(x => x.id === id);
    if (!t) return;
    // switching track: reset TikTok ready flag (không còn dùng iframe nhưng giữ cho tương thích)
    ttReadyRef.current = false;
    setCurrentId(id);
    try { audioRef.current?.pause(); } catch {}

    if (t.kind === 'youtube') {
      destroyYT();
      setIsPlaying(true);
      setProgress(0);
      setDuration(0);
      return;
    }

    if (t.kind === 'tiktok') {
      // Chỉ lấy AUDIO của TikTok — không nhúng iframe nữa.
      destroyYT();
      setProgress(0);
      setDuration(0);
      const a = audioRef.current;
      if (!a) return;
      const playAudio = (src) => {
        a.src = src;
        a.playbackRate = playbackRate;
        a.play().catch(() => {});
      };
      if (t.audioSrc) {
        playAudio(t.audioSrc);
      } else {
        // Lazy resolve cho track cũ (chưa có audioSrc)
        setIsPlaying(false);
        (async () => {
          const meta = await resolveTikTokAudio(t.src);
          if (!meta || !meta.audioSrc) {
            console.warn('[TikTok] Không lấy được audio từ:', t.src);
            return;
          }
          setTracks(list => list.map(x => x.id === t.id
            ? { ...x, audioSrc: meta.audioSrc, videoSrc: meta.videoSrc || x.videoSrc, thumbnail: x.thumbnail || meta.thumbnail, resolvedAt: Date.now() }
            : x));
          // chỉ phát nếu người dùng vẫn đang chọn track này
          if (currentIdRef.current === t.id) playAudio(meta.audioSrc);
        })();
      }
      return;
    }


    if (t.kind === 'audio' || !t.kind) {
      destroyYT();
      if (!audioRef.current) return;
      audioRef.current.src = t.src;
      audioRef.current.playbackRate = playbackRate;
      audioRef.current.play().catch(() => {});
      return;
    }

    destroyYT();
    setIsPlaying(true);
    setProgress(0);
    setDuration(0);
  }, [tracks, playbackRate]);


  const togglePlay = useCallback(() => {
    const cur = tracks.find(t => t.id === currentId);
    if (!cur) {
      if (orderedTracks[0]) playTrack(orderedTracks[0].id);
      return;
    }
    if (cur.kind === 'youtube') {
      const p = ytPlayerRef.current;
      if (!p) return;
      try {
        const state = p.getPlayerState?.();
        if (state === 1) { p.pauseVideo(); setIsPlaying(false); }
        else { p.playVideo(); setIsPlaying(true); }
      } catch {}
      return;
    }
    // TikTok dùng URL tạm thời nên sau khi reload state chỉ còn link gốc.
    // Nếu chưa có audioSrc/src hiện tại thì resolve lại trước khi phát.
    if (cur.kind === 'tiktok' && (!cur.audioSrc || !audioRef.current?.src)) {
      playTrack(cur.id);
      return;
    }
    // TikTok giờ dùng audio element như audio thường
    if (cur.kind && cur.kind !== 'audio' && cur.kind !== 'tiktok') {
      setIsPlaying(p => !p);
      return;
    }

    const a = audioRef.current;
    if (!a) return;
    if (a.paused) a.play().catch(() => {}); else a.pause();
  }, [currentId, orderedTracks, playTrack, tracks, isPlaying, postTikTok, volume]);

  const playableTracks = React.useMemo(() => {
    if (!playbackFilterIds) return orderedTracks;
    return orderedTracks.filter(t => playbackFilterIds.has(t.categoryId));
  }, [orderedTracks, playbackFilterIds]);

  const next = useCallback(() => {
    const list = playableTracks.length ? playableTracks : orderedTracks;
    if (!list.length) return;
    if (mode === 'shuffle') {
      const others = list.filter(t => t.id !== currentId);
      const pick = others.length ? others[Math.floor(Math.random() * others.length)] : list[0];
      playTrack(pick.id);
      return;
    }
    const idx = list.findIndex(t => t.id === currentId);
    const nxt = list[(idx + 1) % list.length];
    playTrack(nxt.id);
  }, [playableTracks, orderedTracks, currentId, mode, playTrack]);

  useEffect(() => { nextRef.current = next; }, [next]);

  const prev = useCallback(() => {
    const list = playableTracks.length ? playableTracks : orderedTracks;
    if (!list.length) return;
    const idx = list.findIndex(t => t.id === currentId);
    const p = list[(idx - 1 + list.length) % list.length];
    playTrack(p.id);
  }, [playableTracks, orderedTracks, currentId, playTrack]);

  const seek = useCallback((sec) => {
    if (Number.isNaN(sec)) return;
    const cur = tracks.find(t => t.id === currentIdRef.current);
    if (cur?.kind === 'youtube' && ytPlayerRef.current) {
      try { ytPlayerRef.current.seekTo(sec, true); setProgress(sec); } catch {}
      return;
    }
    // TikTok đã chuyển sang phát bằng <audio> — dùng nhánh audio bên dưới

    if (audioRef.current) audioRef.current.currentTime = sec;
  }, [tracks, postTikTok]);

  const ytMountRef = useRef(null);
  const currentTrack = tracks.find(t => t.id === currentId) || null;

  useEffect(() => {
    if (!currentTrack) { destroyYT(); return; }
    if (currentTrack.kind !== 'youtube') { destroyYT(); return; }
    let cancelled = false;
    (async () => {
      const YT = await loadYouTubeAPI();
      if (cancelled || !YT || !ytMountRef.current) return;
      destroyYT();
      const videoId = parseYouTube(currentTrack.src);
      if (!videoId) return;
      const target = document.createElement('div');
      target.className = 'yt-player-target';
      ytMountRef.current.innerHTML = '';
      ytMountRef.current.appendChild(target);
      ytPlayerRef.current = new YT.Player(target, {
        videoId,
        playerVars: {
          autoplay: 1, controls: 0, rel: 0, modestbranding: 1,
          playsinline: 1, disablekb: 1, fs: 0, iv_load_policy: 3,
        },
        events: {
          onReady: (e) => {
            try {
              e.target.setVolume(Math.round(volume * 100));
              e.target.setPlaybackRate(playbackRate);
            try {
              if (isMutedRef.current) e.target.mute?.();
              else e.target.unMute?.();
            } catch {}
              e.target.playVideo();
              setDuration(e.target.getDuration() || 0);
            } catch {}
            if (ytPollRef.current) clearInterval(ytPollRef.current);
            ytPollRef.current = setInterval(() => {
              const p = ytPlayerRef.current;
              if (!p) return;
              try {
                setProgress(p.getCurrentTime() || 0);
                const d = p.getDuration() || 0;
                if (d) setDuration(d);
              } catch {}
            }, 500);
          },
          onStateChange: (e) => {
            if (e.data === 1) setIsPlaying(true);
            else if (e.data === 2) setIsPlaying(false);
            else if (e.data === 0) { setIsPlaying(false); if (nextRef.current) nextRef.current(); }
          },
        },
      });
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line
  }, [currentTrack?.id, currentTrack?.kind]);

  /* ==== Track add ==== */
  const resolveCategoryForNewTrack = (categoryIdHint, autoKind) => {
    if (categoryIdHint && findNode(categories, categoryIdHint)) return categoryIdHint;
    // fallback based on kind
    if (autoKind === 'youtube' && findNode(categories, 'cat_youtube')) return 'cat_youtube';
    if (autoKind === 'tiktok' && findNode(categories, 'cat_tiktok')) return 'cat_tiktok';
    if (findNode(categories, 'cat_other')) return 'cat_other';
    return categories[0]?.id || null;
  };

  const addByUrl = useCallback(async (url, name, categoryIdHint = null) => {
    if (!url) return { ok: false, message: 'Vui lòng nhập link nhạc.' };
    let u;
    try { u = new URL(url, window.location.href); } catch { return { ok: false, message: 'Link không hợp lệ.' }; }
    if (!/^https?:$/.test(u.protocol)) return { ok: false, message: 'Chỉ hỗ trợ link http/https.' };

    const autoKind = detectKind(url);
    const kind = autoKind;
    const categoryId = resolveCategoryForNewTrack(categoryIdHint, autoKind);

    if (kind === 'youtube' || kind === 'tiktok' || kind === 'soundcloud') {
      const meta = await oEmbedCheck(kind, url);
      if (!meta) return { ok: false, message: `Không kiểm tra được link ${kind.toUpperCase()}. Kiểm tra link có public không.` };
      const embedUrl = buildEmbed(kind, url, meta.tiktokId || null);
      if (!embedUrl && kind !== 'youtube' && kind !== 'tiktok') return { ok: false, message: 'Link này chưa được hỗ trợ nhúng.' };

      // Với TikTok: lấy luôn URL audio (MP3) để phát bằng <audio> — hỗ trợ đầy đủ volume/tốc độ/seek.
      let ttAudio = null;
      let ttThumb = meta.thumbnail;
      if (kind === 'tiktok') {
        ttAudio = await resolveTikTokAudio(url);
        if (!ttAudio || !ttAudio.audioSrc) {
          return { ok: false, message: 'Không lấy được audio TikTok. Link có thể bị private hoặc dịch vụ tạm ngừng — thử lại sau ít phút.' };
        }
        if (!ttThumb) ttThumb = ttAudio.thumbnail;
      }

      const nm = name?.trim() || meta.title || (ttAudio?.title) || url;
      setTracks(list => [...list, {
        id: genId('p'), name: nm, originalTitle: meta.title || (ttAudio?.title) || nm,
        src: url, embedUrl,
        audioSrc: ttAudio?.audioSrc || null,
        videoSrc: ttAudio?.videoSrc || null,
        resolvedAt: Date.now(),
        kind, categoryId, thumbnail: ttThumb,
        isFile: false, persistSrc: true,
        order: (list.length ? Math.max(...list.map(l => l.order || 0)) + 1 : 1),
      }]);
      return { ok: true, message: `Đã thêm: ${nm}` };
    }



    return await new Promise((resolve) => {
      const probe = new Audio();
      probe.preload = 'metadata';
      probe.crossOrigin = 'anonymous';
      let done = false;
      const cleanup = () => {
        probe.removeEventListener('loadedmetadata', onOk);
        probe.removeEventListener('canplay', onOk);
        probe.removeEventListener('error', onErr);
        try { probe.src = ''; } catch {}
      };
      const onOk = () => {
        if (done) return; done = true; cleanup();
        const nm = name?.trim() || decodeURIComponent(url.split('/').pop() || '').split('?')[0] || 'Track';
        setTracks(list => [...list, {
          id: genId('u'), name: nm, src: url, kind: 'audio', categoryId, isFile: false, persistSrc: true,
          order: (list.length ? Math.max(...list.map(l => l.order || 0)) + 1 : 1),
        }]);
        resolve({ ok: true, message: 'Đã thêm bài hát.' });
      };
      const onErr = () => {
        if (done) return; done = true; cleanup();
        resolve({ ok: false, message: 'Không phát được link này. Link phải là file mp3/m4a/ogg/wav (cho phép CORS) hoặc link YouTube / TikTok.' });
      };
      probe.addEventListener('loadedmetadata', onOk);
      probe.addEventListener('canplay', onOk);
      probe.addEventListener('error', onErr);
      setTimeout(() => onErr(), 12000);
      try { probe.src = url; probe.load(); } catch { onErr(); }
    });
  }, [categories]);

  const addByFile = useCallback((file, categoryIdHint = null) => {
    if (!file) return;
    const categoryId = resolveCategoryForNewTrack(categoryIdHint, 'audio');
    const src = URL.createObjectURL(file);
    setTracks(list => [...list, {
      id: genId('f'), name: file.name, src, kind: 'audio', categoryId, isFile: true, persistSrc: false,
      order: (list.length ? Math.max(...list.map(l => l.order || 0)) + 1 : 1),
    }]);
  // eslint-disable-next-line
  }, [categories]);

  const removeTrack = useCallback((id) => {
    setTracks(list => list.filter(t => t.id !== id));
    if (currentId === id) {
      try { audioRef.current?.pause(); } catch {}
      destroyYT();
      setCurrentId(null);
      setIsPlaying(false);
    }
  }, [currentId]);

  const setOrder = useCallback((id, order) => {
    const n = parseInt(order, 10);
    if (Number.isNaN(n)) return;
    setTracks(list => list.map(t => t.id === id ? { ...t, order: n } : t));
  }, []);

  /* ==== Category CRUD ==== */
  const addCategory = useCallback((parentId, name) => {
    const nm = (name || '').trim();
    if (!nm) return null;
    const node = { id: genId('cat'), name: nm, children: [] };
    setCategories(list => addChildToNode(list, parentId, node));
    return node.id;
  }, []);

  const removeCategory = useCallback((id) => {
    setCategories(list => {
      const node = findNode(list, id);
      if (!node) return list;
      const dead = new Set(collectDescendantIds(node));
      // Reassign tracks in removed categories to 'cat_other' if exists, else null
      setTracks(ts => ts.map(t => dead.has(t.categoryId) ? { ...t, categoryId: findNode(list, 'cat_other') ? 'cat_other' : null } : t));
      return removeNodeById(list, id);
    });
  }, []);

  const renameCategory = useCallback((id, name) => {
    const nm = (name || '').trim();
    if (!nm) return;
    setCategories(list => renameNodeById(list, id, nm));
  }, []);

  const value = {
    tracks: orderedTracks,
    categories,
    addCategory, removeCategory, renameCategory,
    findCategory: (id) => findNode(categories, id),
    collectDescendantIds: (id) => {
      const n = findNode(categories, id);
      return n ? collectDescendantIds(n) : [];
    },
    mode, setMode,
    volume, setVolume,
    playbackRate, setPlaybackRate,
    currentTrack, isPlaying, progress, duration,
    togglePlay, next, prev, playTrack, addByUrl, addByFile, removeTrack, setOrder, seek,
    isMuted, toggleMute,
    ytMountRef, ttIframeRef, audioRef,
    setPlaybackFilterIds,
    // Quyền chỉnh sửa
    canEdit, isAdmin, scope,
    isGuest: !user,
    adminEditLobby, setAdminEditLobby,
  };


  return <MusicContext.Provider value={value}>{children}</MusicContext.Provider>;
};

export const useMusic = () => {
  const ctx = useContext(MusicContext);
  if (!ctx) throw new Error('useMusic must be used inside MusicProvider');
  return ctx;
};

export default MusicContext;
