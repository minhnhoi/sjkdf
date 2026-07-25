import React, { useRef, useState, useMemo, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  FiMusic, FiPlay, FiPause, FiSkipBack, FiSkipForward,
  FiUpload, FiLink, FiTrash2, FiX, FiVolume2, FiVolumeX, FiList, FiChevronDown,
  FiPlus, FiChevronRight, FiFolder, FiEdit2, FiCheck,
} from 'react-icons/fi';
import { useMusic } from '../../context/MusicContext';
import { useLanguage } from '../../context/LanguageContext';
import './MusicPlayer.css';

/* Portal popup anchored to a trigger element — renders to <body> so it
   escapes any parent overflow/z-index and sits above everything. */
const PortalPop = ({ triggerRef, open, align = 'left', children, popRef }) => {
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0 });
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const el = triggerRef?.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setPos({ top: r.bottom + 6, left: align === 'right' ? r.right : r.left, width: r.width });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, triggerRef, align]);
  if (!open || typeof document === 'undefined') return null;
  const style = align === 'right'
    ? { position: 'fixed', top: pos.top, left: pos.left, transform: 'translateX(-100%)', zIndex: 2147483000 }
    : { position: 'fixed', top: pos.top, left: pos.left, zIndex: 2147483000 };
  return createPortal(
    <div ref={popRef} style={style} className="music-portal-pop">{children}</div>,
    document.body
  );
};

const fmt = (s) => {
  if (!s || Number.isNaN(s)) return '0:00';
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60).toString().padStart(2, '0');
  return `${m}:${r}`;
};

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

/* Flatten tree with depth for select options */
const flattenTree = (nodes, depth = 0, out = []) => {
  for (const n of nodes) {
    out.push({ id: n.id, name: n.name, depth });
    if (n.children?.length) flattenTree(n.children, depth + 1, out);
  }
  return out;
};

/* ==== Recursive category node with hover flyout submenu ==== */
const CategoryNode = ({
  node, depth, selectedId, onSelect, tracks, collectDescendantIds,
  onAddChild, onRemove, onRename,
  activeSiblingId, onActivate, canEdit = true,
}) => {
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [renameVal, setRenameVal] = useState(node.name);
  const [activeChildId, setActiveChildId] = useState(null);
  const hasChildren = node.children && node.children.length > 0;
  const isOpen = activeSiblingId === node.id;

  // Reset children's sticky selection when this node closes
  useEffect(() => { if (!isOpen) setActiveChildId(null); }, [isOpen]);

  const count = useMemo(() => {
    const ids = new Set(collectDescendantIds(node.id));
    return tracks.filter(t => ids.has(t.categoryId)).length;
  }, [tracks, node.id, collectDescendantIds]);

  const doAdd = () => {
    const nm = newName.trim();
    if (!nm) { setAdding(false); return; }
    onAddChild(node.id, nm);
    setNewName('');
    setAdding(false);
  };
  const doRename = () => {
    const nm = renameVal.trim();
    if (nm && nm !== node.name) onRename(node.id, nm);
    setRenaming(false);
  };

  return (
    <div
      className={`cat-node ${hasChildren ? 'has-children' : ''} ${isOpen ? 'is-open' : ''}`}
      onMouseEnter={() => onActivate?.(node.id)}
    >
      <div className={`cat-row ${selectedId === node.id ? 'is-active' : ''}`}>
        <span className="cat-caret cat-caret--empty"><FiFolder /></span>
        {renaming ? (
          <input
            className="cat-rename-input"
            autoFocus
            value={renameVal}
            onChange={(e) => setRenameVal(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') doRename(); if (e.key === 'Escape') { setRenaming(false); setRenameVal(node.name); } }}
            onBlur={doRename}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <button type="button" className="cat-label" onClick={() => onSelect(node.id)}>
            <span className="cat-name">{node.name}</span>
            <span className="cat-count">{count}</span>
          </button>
        )}
        {canEdit && (
        <div className="cat-actions">
          <button
            type="button"
            className="cat-icon-btn"
            title="Đổi tên"
            onClick={(e) => { e.stopPropagation(); setRenaming(true); setRenameVal(node.name); }}
          >
            <FiEdit2 />
          </button>
          <button
            type="button"
            className="cat-icon-btn cat-icon-btn--danger"
            title="Xoá danh mục"
            onClick={(e) => {
              e.stopPropagation();
              if (window.confirm(`Xoá danh mục "${node.name}"? Các bài trong danh mục con sẽ chuyển về "Khác".`)) {
                onRemove(node.id);
              }
            }}
          >
            <FiTrash2 />
          </button>
        </div>
        )}
        {hasChildren && <span className="cat-flyout-caret"><FiChevronRight /></span>}
      </div>

      {/* Flyout submenu — sticky: stays open until another sibling is hovered or user clicks outside */}
      <div className="cat-flyout">
        {hasChildren && node.children.map(c => (
          <CategoryNode
            key={c.id}
            node={c}
            depth={depth + 1}
            selectedId={selectedId}
            onSelect={onSelect}
            tracks={tracks}
            collectDescendantIds={collectDescendantIds}
            onAddChild={onAddChild}
            onRemove={onRemove}
            onRename={onRename}
            activeSiblingId={activeChildId}
            onActivate={setActiveChildId}
            canEdit={canEdit}
          />
        ))}
        {canEdit && (adding ? (
          <div className="cat-add-row cat-add-row--child">
            <input
              autoFocus
              className="cat-add-input"
              placeholder="Tên danh mục con..."
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') doAdd(); if (e.key === 'Escape') { setAdding(false); setNewName(''); } }}
              onClick={(e) => e.stopPropagation()}
            />
            <button type="button" className="cat-icon-btn cat-icon-btn--primary" onClick={doAdd} title="Thêm"><FiCheck /></button>
            <button type="button" className="cat-icon-btn" onClick={() => { setAdding(false); setNewName(''); }} title="Huỷ"><FiX /></button>
          </div>
        ) : (
          <button
            type="button"
            className="cat-child-add"
            onClick={(e) => { e.stopPropagation(); setAdding(true); }}
            title={`Thêm mục con trong "${node.name}"`}
          >
            <FiPlus /> <span>Thêm mục con</span>
          </button>
        ))}
      </div>
    </div>
  );
};

/* Wrapper that tracks which top-level node is "sticky-open".
   Once you hover a node, its flyout stays open until you hover another
   sibling, or click outside the whole menu. */
const CategoryList = ({ nodes, ...rest }) => {
  const [activeTopId, setActiveTopId] = useState(null);
  return nodes.map(node => (
    <CategoryNode
      key={node.id}
      node={node}
      depth={0}
      {...rest}
      activeSiblingId={activeTopId}
      onActivate={setActiveTopId}
    />
  ));
};

const MusicPlayer = () => {
  const { t } = useLanguage();
  const {
    tracks, categories, addCategory, removeCategory, renameCategory,
    findCategory, collectDescendantIds,
    mode, setMode, volume, setVolume, playbackRate, setPlaybackRate,
    currentTrack, isPlaying, progress, duration,
    togglePlay, next, prev, playTrack, addByUrl, addByFile, removeTrack, setOrder, seek,
    isMuted, toggleMute,
    ytMountRef, ttIframeRef, audioRef,
    setPlaybackFilterIds,
    canEdit, isAdmin, isGuest, scope,
  } = useMusic();

  /* ==== TikTok silent-video sync ====
     Video (không tiếng) dùng làm ảnh nền động cho track TikTok.
     Không dùng React state — sync trực tiếp với audioRef để không lệch. */
  const ttVideoRef = useRef(null);
  const [ttAspect, setTtAspect] = useState(null); // tự tính theo video thật, null = chưa biết
  useEffect(() => { setTtAspect(null); }, [currentTrack?.id]);
  const onTtLoadedMeta = () => {
    const v = ttVideoRef.current;
    if (!v || !v.videoWidth || !v.videoHeight) return;
    setTtAspect(`${v.videoWidth} / ${v.videoHeight}`);
  };
  useEffect(() => {
    const v = ttVideoRef.current;
    const a = audioRef?.current;
    if (!v || !a) return;
    if (currentTrack?.kind !== 'tiktok' || !currentTrack?.videoSrc) return;

    // Đồng bộ tối thiểu để giảm tải CPU cho iframe TikTok / video decode.
    // - KHÔNG lắng nghe 'timeupdate' (fire liên tục → set currentTime gây lag/giật).
    // - Chỉ chỉnh currentTime khi lệch > 0.6s và chỉ vào các mốc play/pause/seek.
    // - Kiểm tra drift định kỳ 2s bằng interval nhẹ (không dùng RAF).
    const syncTime = () => {
      const drift = Math.abs((v.currentTime || 0) - (a.currentTime || 0));
      if (drift > 0.6) {
        try { v.currentTime = a.currentTime; } catch {}
      }
    };
    const onPlay = () => { syncTime(); v.play().catch(() => {}); };
    const onPause = () => { v.pause(); };
    const onSeek = () => { syncTime(); };
    const onRate = () => { try { v.playbackRate = a.playbackRate; } catch {} };

    a.addEventListener('play', onPlay);
    a.addEventListener('pause', onPause);
    a.addEventListener('seeked', onSeek);
    a.addEventListener('ratechange', onRate);

    const driftTimer = setInterval(() => {
      if (a.paused || v.paused) return;
      syncTime();
    }, 2000);

    try { v.playbackRate = a.playbackRate; } catch {}
    if (!a.paused) { syncTime(); v.play().catch(() => {}); } else { v.pause(); }

    return () => {
      a.removeEventListener('play', onPlay);
      a.removeEventListener('pause', onPause);
      a.removeEventListener('seeked', onSeek);
      a.removeEventListener('ratechange', onRate);
      clearInterval(driftTimer);
    };
  }, [currentTrack?.id, currentTrack?.kind, currentTrack?.videoSrc, audioRef]);


  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [addCategoryId, setAddCategoryId] = useState('');
  const [addStatus, setAddStatus] = useState(null);
  const [checking, setChecking] = useState(false);
  const [listFilter, setListFilter] = useState('all'); // 'all' | categoryId
  const [listOpen, setListOpen] = useState(false);
  const [rootAdding, setRootAdding] = useState(false);
  const [rootNewName, setRootNewName] = useState('');
  const [addCatOpen, setAddCatOpen] = useState(false);
  const [addCatRootAdding, setAddCatRootAdding] = useState(false);
  const [addCatRootName, setAddCatRootName] = useState('');
  const listMenuRef = useRef(null);
  const listPopRef = useRef(null);
  const addCatMenuRef = useRef(null);
  const addCatPopRef = useRef(null);
  const fileRef = useRef(null);

  const flatCats = useMemo(() => flattenTree(categories), [categories]);

  useEffect(() => {
    // ensure add form has a default selection
    if (!addCategoryId && flatCats[0]) setAddCategoryId(flatCats[0].id);
  }, [flatCats, addCategoryId]);

  useEffect(() => {
    if (!listOpen) return;
    const onDoc = (e) => {
      const inTrigger = listMenuRef.current && listMenuRef.current.contains(e.target);
      const inPop = listPopRef.current && listPopRef.current.contains(e.target);
      if (!inTrigger && !inPop) setListOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [listOpen]);

  useEffect(() => {
    if (!addCatOpen) return;
    const onDoc = (e) => {
      const inTrigger = addCatMenuRef.current && addCatMenuRef.current.contains(e.target);
      const inPop = addCatPopRef.current && addCatPopRef.current.contains(e.target);
      if (!inTrigger && !inPop) setAddCatOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [addCatOpen]);

  const handleAddUrl = async () => {
    if (!url.trim() || checking) return;
    setChecking(true);
    setAddStatus({ ok: null, message: t('musicPlayer.checkingUrl') });
    const r = await addByUrl(url.trim(), name.trim(), addCategoryId || null);
    setChecking(false);
    setAddStatus(r);
    if (r.ok) { setUrl(''); setName(''); }
    setTimeout(() => setAddStatus(null), 5000);
  };

  const handleFile = (e) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach(f => addByFile(f, addCategoryId || null));
    e.target.value = '';
  };

  const doRootAdd = () => {
    const nm = rootNewName.trim();
    if (!nm) { setRootAdding(false); return; }
    addCategory(null, nm);
    setRootNewName('');
    setRootAdding(false);
  };

  const doAddCatRootAdd = () => {
    const nm = addCatRootName.trim();
    if (!nm) { setAddCatRootAdding(false); return; }
    const created = addCategory(null, nm);
    if (created) setAddCategoryId(created);
    setAddCatRootName('');
    setAddCatRootAdding(false);
  };

  const addCatLabel = useMemo(() => {
    const c = flatCats.find(x => x.id === addCategoryId);
    return c ? c.name : t('musicPlayer.selectCategory');
  }, [flatCats, addCategoryId]);

  const filterIds = useMemo(() => {
    if (listFilter === 'all') return null;
    return new Set(collectDescendantIds(listFilter));
  }, [listFilter, collectDescendantIds]);

  // Restrict playback (next/prev) to the currently filtered category
  useEffect(() => {
    if (typeof setPlaybackFilterIds === 'function') {
      setPlaybackFilterIds(filterIds);
    }
  }, [filterIds, setPlaybackFilterIds]);

  const displayTracks = useMemo(() => {
    const filtered = filterIds ? tracks.filter(t => filterIds.has(t.categoryId)) : tracks;
    if (isPlaying && currentTrack && filtered.some(t => t.id === currentTrack.id)) {
      const rest = filtered.filter(t => t.id !== currentTrack.id);
      const cur = filtered.find(t => t.id === currentTrack.id);
      return [cur, ...rest];
    }
    return filtered;
  }, [tracks, filterIds, isPlaying, currentTrack]);

  const filterLabel = listFilter === 'all' ? 'Tất cả' : (findCategory(listFilter)?.name || 'Tất cả');
  const isYT = currentTrack?.kind === 'youtube';
  const isTT = currentTrack?.kind === 'tiktok';
  // TikTok giờ phát dạng audio-only → không hiện iframe video, chỉ show artwork như audio.
  const showVideo = currentTrack && currentTrack.kind === 'youtube';
  const catNameForTrack = (t) => findCategory(t.categoryId)?.name || '—';



  if (typeof document === 'undefined') return null;
  return createPortal(
    (<>
      <button
        type="button"
        className={`music-fab ${isPlaying ? 'is-playing' : 'is-idle'}`}
        onClick={() => setOpen(true)}
        title={t('musicPlayer.fabTitle')}
        aria-label={t('musicPlayer.fabTitle')}
      >
        <FiMusic />
        {tracks.length > 0 && <span className="music-fab__mini">{tracks.length}</span>}
      </button>

      <div
        className={`music-overlay ${open ? 'is-open' : 'is-hidden'}`}
        onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
      >
        <div className="music-panel" role="dialog" aria-modal="true">
          <div className="music-panel__head">
            <div className="music-panel__title">
              <FiMusic /> {t('musicPlayer.title')}
              {isGuest && (
                <span
                  title={t('musicPlayer.guestTip')}
                  style={{
                    marginLeft: 10, padding: '2px 8px', borderRadius: 999,
                    fontSize: '0.72rem', background: 'rgba(148,163,184,0.2)',
                    color: '#cbd5e1', border: '1px solid rgba(148,163,184,0.3)',
                  }}
                >{t('musicPlayer.guestBadge')}</span>
              )}
              {!isGuest && scope === 'lobby' && isAdmin && (
                <span
                  title={t('musicPlayer.editingTip')}
                  style={{
                    marginLeft: 10, padding: '2px 8px', borderRadius: 999,
                    fontSize: '0.72rem', background: 'rgba(250,204,21,0.18)',
                    color: '#fde68a', border: '1px solid rgba(250,204,21,0.4)',
                  }}
                >{t('musicPlayer.editingBadge')}</span>
              )}
            </div>
            <button className="music-panel__close" onClick={() => setOpen(false)} aria-label={t('musicPlayer.close')}><FiX /></button>
          </div>

          <div className="music-panel__body">
            {/* Add row — chỉ hiện khi có quyền chỉnh sửa */}
            {canEdit && (
            <div className="music-add-row">
              <div className="music-list-menu music-add-cat" ref={addCatMenuRef}>
                <button
                  type="button"
                  className="music-btn music-add-cat__btn"
                  onClick={() => setAddCatOpen(o => !o)}
                  title={t('musicPlayer.chooseCategory')}
                >
                  <FiFolder /> <span className="music-add-cat__label">{addCatLabel}</span> <FiChevronDown />
                </button>
                <PortalPop triggerRef={addCatMenuRef} open={addCatOpen} popRef={addCatPopRef}>
                  <div className="music-list-menu__pop cat-pop is-portal" role="menu" onClick={(e) => e.stopPropagation()}>

                    {categories.length === 0 && (
                      <div style={{ padding: '8px 10px', color: '#94a3b8', fontSize: '0.85rem' }}>
                        {t('musicPlayer.noCategories')}
                      </div>
                    )}
                    <CategoryList
                      nodes={categories}
                      selectedId={addCategoryId}
                      onSelect={(id) => { setAddCategoryId(id); setAddCatOpen(false); }}
                      tracks={tracks}
                      collectDescendantIds={collectDescendantIds}
                      onAddChild={addCategory}
                      onRemove={removeCategory}
                      onRename={renameCategory}
                      canEdit={canEdit}
                    />

                    {addCatRootAdding ? (
                      <div className="cat-add-row" style={{ paddingLeft: 8 }}>
                        <input
                          autoFocus
                          className="cat-add-input"
                          placeholder={t('musicPlayer.newCategoryPh')}
                          value={addCatRootName}
                          onChange={(e) => setAddCatRootName(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') doAddCatRootAdd(); if (e.key === 'Escape') { setAddCatRootAdding(false); setAddCatRootName(''); } }}
                        />
                        <button type="button" className="cat-icon-btn cat-icon-btn--primary" onClick={doAddCatRootAdd} title="Thêm"><FiCheck /></button>
                        <button type="button" className="cat-icon-btn" onClick={() => { setAddCatRootAdding(false); setAddCatRootName(''); }} title="Huỷ"><FiX /></button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="cat-root-add"
                        onClick={() => setAddCatRootAdding(true)}
                      >
                        <FiPlus /> {t('musicPlayer.addCategory')}
                      </button>
                    )}
                  </div>
                </PortalPop>
              </div>
              <input
                type="text"
                placeholder={t('musicPlayer.urlPh')}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <input
                type="text"
                placeholder={t('musicPlayer.namePh')}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <button className="music-btn music-btn--primary" onClick={handleAddUrl} disabled={checking}>
                <FiLink /> {checking ? t('musicPlayer.checking') : t('musicPlayer.addBtn')}
              </button>
            </div>
            )}
            {canEdit && addStatus && (
              <div
                className="music-add-status"
                style={{
                  marginBottom: 12,
                  padding: '8px 12px',
                  borderRadius: 8,
                  fontSize: '0.85rem',
                  background: addStatus.ok === true
                    ? 'rgba(34,197,94,0.15)'
                    : addStatus.ok === false
                      ? 'rgba(239,68,68,0.15)'
                      : 'rgba(148,163,184,0.15)',
                  color: addStatus.ok === true ? '#86efac' : addStatus.ok === false ? '#fca5a5' : '#cbd5e1',
                  border: `1px solid ${addStatus.ok === true ? 'rgba(34,197,94,0.35)' : addStatus.ok === false ? 'rgba(239,68,68,0.35)' : 'rgba(148,163,184,0.3)'}`,
                }}
              >
                {addStatus.message}
              </div>
            )}

            <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
              {canEdit && (
                <>
                  <button className="music-btn" onClick={() => fileRef.current?.click()}>
                    <FiUpload /> {t('musicPlayer.chooseFile')}
                  </button>
                  <input ref={fileRef} type="file" accept="audio/*" multiple hidden onChange={handleFile} />
                </>
              )}

              {/* Category filter dropdown */}
              <div className="music-list-menu" ref={listMenuRef}>
                <button
                  className={`music-btn ${listFilter !== 'all' ? 'is-filtered' : ''}`}
                  onClick={() => setListOpen(o => !o)}
                  title={t('musicPlayer.filterMenu')}
                >
                  <FiList /> {t('musicPlayer.categoryLabel')}: {filterLabel} <FiChevronDown />
                </button>
                <PortalPop triggerRef={listMenuRef} open={listOpen} popRef={listPopRef}>
                  <div className="music-list-menu__pop cat-pop is-portal" role="menu" onClick={(e) => e.stopPropagation()}>

                    <div className={`cat-row cat-row--all ${listFilter === 'all' ? 'is-active' : ''}`}>
                      <span className="cat-caret cat-caret--empty"><FiFolder /></span>
                      <button type="button" className="cat-label" onClick={() => { setListFilter('all'); setListOpen(false); }}>
                        <span className="cat-name">{t('musicPlayer.all')}</span>
                        <span className="cat-count">{tracks.length}</span>
                      </button>
                    </div>

                    <CategoryList
                      nodes={categories}
                      selectedId={listFilter}
                      onSelect={(id) => { setListFilter(id); setListOpen(false); }}
                      tracks={tracks}
                      collectDescendantIds={collectDescendantIds}
                      onAddChild={addCategory}
                      onRemove={removeCategory}
                      onRename={renameCategory}
                      canEdit={canEdit}
                    />

                    {/* Root-level add — always at bottom */}
                    {canEdit && (rootAdding ? (
                      <div className="cat-add-row" style={{ paddingLeft: 8 }}>
                        <input
                          autoFocus
                          className="cat-add-input"
                          placeholder={t('musicPlayer.newCategoryPh')}
                          value={rootNewName}
                          onChange={(e) => setRootNewName(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') doRootAdd(); if (e.key === 'Escape') { setRootAdding(false); setRootNewName(''); } }}
                        />
                        <button type="button" className="cat-icon-btn cat-icon-btn--primary" onClick={doRootAdd} title="Thêm"><FiCheck /></button>
                        <button type="button" className="cat-icon-btn" onClick={() => { setRootAdding(false); setRootNewName(''); }} title="Huỷ"><FiX /></button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="cat-root-add"
                        onClick={() => setRootAdding(true)}
                      >
                        <FiPlus /> {t('musicPlayer.addCategory')}
                      </button>
                    ))}
                  </div>
                </PortalPop>
              </div>

              <div className="music-modes ms-auto">
                <button className={`music-mode ${mode === 'sequential' ? 'is-active' : ''}`} onClick={() => setMode('sequential')}>{t('musicPlayer.seq')}</button>
                <button className={`music-mode ${mode === 'shuffle' ? 'is-active' : ''}`} onClick={() => setMode('shuffle')}>{t('musicPlayer.shuffle')}</button>
                <button className={`music-mode ${mode === 'numbered' ? 'is-active' : ''}`} onClick={() => setMode('numbered')}>{t('musicPlayer.numbered')}</button>
              </div>
            </div>

            {displayTracks.length === 0 ? (
              <div className="music-empty">
                {tracks.length === 0
                  ? t('musicPlayer.empty')
                  : t('musicPlayer.emptyFiltered', { name: filterLabel })}
              </div>
            ) : (
              <ul className="music-list">
                {displayTracks.map((track, i) => {
                  const isCurrent = currentTrack?.id === track.id;
                  return (
                    <li key={track.id} className={`music-item ${isCurrent ? 'is-current' : ''} ${isCurrent && isPlaying ? 'is-playing' : ''}`}>
                      <div className="music-item__order">
                        {isCurrent && isPlaying ? (
                          <span className="music-bars" aria-label={t('musicPlayer.playing')}>
                            <span></span><span></span><span></span><span></span>
                          </span>
                        ) : canEdit ? (
                          <input
                            type="number"
                            min="1"
                            value={track.order ?? i + 1}
                            onChange={(e) => setOrder(track.id, e.target.value)}
                            title={t('musicPlayer.order')}
                          />
                        ) : (
                          <span style={{ opacity: 0.65 }}>{track.order ?? i + 1}</span>
                        )}
                      </div>
                      <div className="music-item__name" title={track.name}>
                        <span className="music-source music-source--cat">{catNameForTrack(track)}</span>
                        {track.name}
                      </div>
                      <div className="music-item__actions">
                        <button
                          className={`music-btn ${isCurrent && isPlaying ? 'music-btn--primary' : ''}`}
                          onClick={() => { if (isCurrent) togglePlay(); else playTrack(track.id); }}
                          title={isCurrent && isPlaying ? t('musicPlayer.pause') : t('musicPlayer.play')}
                        >
                          {isCurrent && isPlaying ? <FiPause /> : <FiPlay />}
                        </button>
                        {canEdit && (
                          <button className="music-btn music-btn--danger" onClick={() => removeTrack(track.id)} title={t('musicPlayer.remove')}>
                            <FiTrash2 />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Player — split 50/50: video | title+controls */}
          <div className="music-panel__player">
            <div className={`music-media ${showVideo ? 'has-video' : isTT ? 'is-tiktok' : 'no-video'}`}>
              <div
                className={`music-video-wrap ${isTT ? 'music-video-wrap--auto' : ''}`}
                style={{
                  aspectRatio: isTT
                    ? (ttAspect || (currentTrack?.videoSrc ? undefined : '9 / 16'))
                    : '16 / 9',
                }}
              >
                {showVideo ? (
                  <>
                    <div ref={ytMountRef} className="music-video-frame" />
                    <div className="music-video-lock" title={t('musicPlayer.videoLocked')} />
                  </>
                ) : isTT && currentTrack?.videoSrc ? (
                  <>
                    <video
                      ref={ttVideoRef}
                      className="music-tt-video"
                      src={currentTrack.videoSrc}
                      muted
                      playsInline
                      preload="metadata"
                      disablePictureInPicture
                      poster={currentTrack.thumbnail || undefined}
                      onLoadedMetadata={onTtLoadedMeta}
                    />
                    <div className="music-video-lock" title={t('musicPlayer.videoSilent')} />
                  </>
                ) : currentTrack?.thumbnail ? (
                  <div
                    className="music-video-empty"
                    style={{
                      backgroundImage: `url(${currentTrack.thumbnail})`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                      backgroundRepeat: 'no-repeat',
                    }}
                  />
                ) : (
                  <div className="music-video-empty">
                    <FiMusic />
                    <span>{currentTrack ? (isTT ? t('musicPlayer.tiktokAudio') : t('musicPlayer.audio')) : t('musicPlayer.notPlaying')}</span>
                  </div>
                )}
                {/* Ẩn iframe TikTok cũ — giữ ref cho compat */}
                <iframe
                  ref={ttIframeRef}
                  style={{ display: 'none' }}
                  title="tiktok-legacy-ref"
                  aria-hidden="true"
                />
              </div>




              {/* Right half: title + controls */}
              <div className="music-side">
                <div className="music-side__title" title={currentTrack?.name || ''}>
                  {currentTrack ? currentTrack.name : t('musicPlayer.notPlaying')}
                </div>
                <div className="music-side__meta">
                  {currentTrack?.kind === 'youtube' && <span className="music-tag music-tag--yt">YOUTUBE</span>}
                  {currentTrack?.kind === 'tiktok' && <span className="music-tag music-tag--tt">TIKTOK</span>}
                  {/* Với YouTube: luôn hiển thị tiêu đề thật (originalTitle được oEmbed tự cập nhật).
                      Với các nguồn khác: chỉ hiện khi khác tên do người dùng đặt. */}
                  {currentTrack?.kind === 'youtube' && currentTrack?.originalTitle && (
                    <span className="music-side__origtitle" title={currentTrack.originalTitle}>
                      {currentTrack.originalTitle}
                    </span>
                  )}
                  {currentTrack && currentTrack.kind !== 'youtube' && currentTrack.originalTitle
                    && currentTrack.originalTitle !== currentTrack.name && (
                    <span className="music-side__origtitle" title={currentTrack.originalTitle}>
                      {currentTrack.originalTitle}
                    </span>
                  )}
                </div>


                <div className="music-progress">
                  <span className="music-time">{fmt(progress)}</span>
                  <input
                    type="range"
                    min="0"
                    max={duration || 0}
                    step="0.1"
                    value={progress}
                    onChange={(e) => seek(parseFloat(e.target.value))}
                  />
                  <span className="music-time">{fmt(duration)}</span>
                </div>

                <div className="music-progress">
                  <button
                    type="button"
                    className={`music-mute-btn ${isMuted ? 'is-muted' : ''}`}
                    onClick={toggleMute}
                    title={isMuted ? t('musicPlayer.unmute') : t('musicPlayer.mute')}
                    aria-label={isMuted ? t('musicPlayer.unmute') : t('musicPlayer.mute')}
                  >
                    {isMuted ? <FiVolumeX /> : <FiVolume2 />}
                  </button>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={volume}
                    onChange={(e) => setVolume(parseFloat(e.target.value))}
                  />
                </div>

                <div className="music-speed-row">
                  <span className="music-speed-label">{t('musicPlayer.speed')}</span>
                  <div className="music-speed-pills">
                    {RATES.map(r => (
                      <button
                        key={r}
                        type="button"
                        className={`music-speed-pill ${Math.abs(playbackRate - r) < 0.001 ? 'is-active' : ''}`}
                        onClick={() => setPlaybackRate(r)}
                      >
                        {r}x
                      </button>
                    ))}
                  </div>
                </div>



                <div className="music-controls">
                  <button className="music-btn" onClick={prev} title={t('musicPlayer.prev')}><FiSkipBack /></button>
                  <button className="music-btn music-btn--primary" onClick={togglePlay} title={isPlaying ? t('musicPlayer.pause') : t('musicPlayer.play')}>
                    {isPlaying ? <FiPause /> : <FiPlay />}
                  </button>
                  <button className="music-btn" onClick={next} title={t('musicPlayer.next')}><FiSkipForward /></button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>),
    document.body
  );
};

export default MusicPlayer;
