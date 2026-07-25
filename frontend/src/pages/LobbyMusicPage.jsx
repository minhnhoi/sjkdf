import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Card, Badge } from 'react-bootstrap';
import {
  FiMusic, FiHeadphones, FiEdit3, FiArrowLeft,
  FiLink, FiUpload, FiTrash2, FiPlay, FiPause,
  FiFolder, FiChevronDown, FiChevronRight, FiPlus, FiEdit2, FiCheck, FiX,
  FiList,
} from 'react-icons/fi';
import { Link } from 'react-router-dom';
import AppLayout from '../components/layout/AppLayout';
import { useMusic } from '../context/MusicContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import '../components/music/MusicPlayer.css';

/* -- Small local Portal popup anchored to a trigger, mirrors MusicPlayer -- */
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

/* Category tree with add/rename/delete — mirrors MusicPlayer's CategoryNode */
const CategoryNode = ({
  node, depth, selectedId, onSelect, tracks, collectDescendantIds,
  onAddChild, onRemove, onRename,
  activeSiblingId, onActivate, canEdit = true, t,
}) => {
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [renameVal, setRenameVal] = useState(node.name);
  const [activeChildId, setActiveChildId] = useState(null);
  const hasChildren = node.children && node.children.length > 0;
  const isOpen = activeSiblingId === node.id;

  useEffect(() => { if (!isOpen) setActiveChildId(null); }, [isOpen]);

  const count = useMemo(() => {
    const ids = new Set(collectDescendantIds(node.id));
    return tracks.filter(x => ids.has(x.categoryId)).length;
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
              title={t('lobbyMusicPage.rename')}
              onClick={(e) => { e.stopPropagation(); setRenaming(true); setRenameVal(node.name); }}
            >
              <FiEdit2 />
            </button>
            <button
              type="button"
              className="cat-icon-btn cat-icon-btn--danger"
              title={t('lobbyMusicPage.del')}
              onClick={(e) => {
                e.stopPropagation();
                if (window.confirm(t('lobbyMusicPage.confirmDelCat', { name: node.name }))) {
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
            t={t}
          />
        ))}
        {canEdit && (adding ? (
          <div className="cat-add-row cat-add-row--child">
            <input
              autoFocus
              className="cat-add-input"
              placeholder={t('lobbyMusicPage.newSubcategoryPh')}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') doAdd(); if (e.key === 'Escape') { setAdding(false); setNewName(''); } }}
              onClick={(e) => e.stopPropagation()}
            />
            <button type="button" className="cat-icon-btn cat-icon-btn--primary" onClick={doAdd}><FiCheck /></button>
            <button type="button" className="cat-icon-btn" onClick={() => { setAdding(false); setNewName(''); }}><FiX /></button>
          </div>
        ) : (
          <button
            type="button"
            className="cat-child-add"
            onClick={(e) => { e.stopPropagation(); setAdding(true); }}
          >
            <FiPlus /> <span>{t('lobbyMusicPage.addSubcategory')}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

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

/**
 * Lobby music admin page — the guest-facing playlist. UI mirrors the main
 * music player: rounded add row + category dropdown with tree/edit controls.
 */
const LobbyMusicPage = () => {
  const { isAdmin } = useAuth();
  const { t } = useLanguage();
  const {
    setAdminEditLobby,
    tracks, categories, scope, canEdit,
    addCategory, removeCategory, renameCategory,
    collectDescendantIds, findCategory,
    addByUrl, addByFile, removeTrack,
    currentTrack, isPlaying, togglePlay, playTrack,
  } = useMusic();

  useEffect(() => {
    if (!isAdmin) return;
    setAdminEditLobby(true);
    return () => setAdminEditLobby(false);
  }, [isAdmin, setAdminEditLobby]);

  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [addCategoryId, setAddCategoryId] = useState('');
  const [addStatus, setAddStatus] = useState(null);
  const [checking, setChecking] = useState(false);
  const [listFilter, setListFilter] = useState('all');
  const [listOpen, setListOpen] = useState(false);
  const [addCatOpen, setAddCatOpen] = useState(false);
  const [rootAdding, setRootAdding] = useState(false);
  const [rootNewName, setRootNewName] = useState('');
  const [addCatRootAdding, setAddCatRootAdding] = useState(false);
  const [addCatRootName, setAddCatRootName] = useState('');
  const fileRef = useRef(null);
  const listMenuRef = useRef(null);
  const listPopRef = useRef(null);
  const addCatMenuRef = useRef(null);
  const addCatPopRef = useRef(null);

  // First cat default
  useEffect(() => {
    if (!addCategoryId && categories[0]) setAddCategoryId(categories[0].id);
  }, [categories, addCategoryId]);

  useEffect(() => {
    if (!listOpen) return;
    const onDoc = (e) => {
      const inT = listMenuRef.current && listMenuRef.current.contains(e.target);
      const inP = listPopRef.current && listPopRef.current.contains(e.target);
      if (!inT && !inP) setListOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [listOpen]);

  useEffect(() => {
    if (!addCatOpen) return;
    const onDoc = (e) => {
      const inT = addCatMenuRef.current && addCatMenuRef.current.contains(e.target);
      const inP = addCatPopRef.current && addCatPopRef.current.contains(e.target);
      if (!inT && !inP) setAddCatOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [addCatOpen]);

  const handleAddUrl = async () => {
    if (!url.trim() || checking) return;
    setChecking(true);
    setAddStatus({ ok: null, message: t('lobbyMusicPage.checking') });
    const r = await addByUrl(url.trim(), name.trim(), addCategoryId || null);
    setChecking(false);
    setAddStatus(r?.message ? r : { ok: !!r?.ok, message: r?.ok ? t('lobbyMusicPage.addOk') : t('lobbyMusicPage.addFail') });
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

  const catNameForTrack = (tr) => findCategory?.(tr.categoryId)?.name || '—';
  const addCatLabel = useMemo(() => {
    const c = findCategory?.(addCategoryId);
    return c ? c.name : t('lobbyMusicPage.category');
  }, [addCategoryId, findCategory, t]);

  const filterIds = useMemo(() => {
    if (listFilter === 'all') return null;
    return new Set(collectDescendantIds(listFilter));
  }, [listFilter, collectDescendantIds]);

  const displayTracks = useMemo(() => {
    return filterIds ? tracks.filter(tr => filterIds.has(tr.categoryId)) : tracks;
  }, [tracks, filterIds]);

  const filterLabel = listFilter === 'all'
    ? t('lobbyMusicPage.allCategories')
    : (findCategory?.(listFilter)?.name || t('lobbyMusicPage.allCategories'));

  const statusStyle = addStatus ? {
    marginTop: 10, padding: '8px 12px', borderRadius: 8,
    fontSize: '0.85rem',
    background: addStatus.ok === true
      ? 'rgba(34,197,94,0.15)'
      : addStatus.ok === false
        ? 'rgba(239,68,68,0.15)'
        : 'rgba(148,163,184,0.15)',
    color: addStatus.ok === true ? '#86efac' : addStatus.ok === false ? '#fca5a5' : '#cbd5e1',
    border: `1px solid ${addStatus.ok === true ? 'rgba(34,197,94,0.35)' : addStatus.ok === false ? 'rgba(239,68,68,0.35)' : 'rgba(148,163,184,0.3)'}`,
  } : null;

  return (
    <AppLayout>
      <div className="d-flex align-items-center justify-content-between mb-3 flex-wrap gap-2">
        <div>
          <h4 className="mb-1 d-flex align-items-center gap-2">
            <FiHeadphones /> {t('lobbyMusicPage.title')}
            {scope === 'lobby' && (
              <Badge bg="warning" text="dark" className="ms-2">
                {t('lobbyMusicPage.editingBadge')}
              </Badge>
            )}
          </h4>
          <div className="text-secondary" style={{ fontSize: '0.9rem' }}>
            {t('lobbyMusicPage.subtitle')}
          </div>
        </div>
        <Link to="/dashboard" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-2">
          <FiArrowLeft /> {t('lobbyMusicPage.back')}
        </Link>
      </div>

      {/* Add form — same look as main music player */}
      <Card className="glass-panel mb-3">
        <Card.Body>
          <div className="fw-semibold mb-2 d-flex align-items-center gap-2">
            <FiMusic /> {t('lobbyMusicPage.addTitle')}
          </div>
          <div className="text-secondary mb-3" style={{ fontSize: '0.88rem' }}>
            {t('lobbyMusicPage.addHint')}
          </div>

          {!canEdit && (
            <div style={{
              padding: '8px 12px', borderRadius: 8, fontSize: '0.85rem',
              background: 'rgba(239,68,68,0.12)', color: '#fca5a5',
              border: '1px solid rgba(239,68,68,0.3)', marginBottom: 12,
            }}>
              {t('lobbyMusicPage.needAdmin')}
            </div>
          )}

          <fieldset disabled={!canEdit} style={{ border: 0, padding: 0, margin: 0 }}>
            <div className="music-add-row">
              <div className="music-list-menu music-add-cat" ref={addCatMenuRef}>
                <button
                  type="button"
                  className="music-btn music-add-cat__btn"
                  onClick={() => setAddCatOpen(o => !o)}
                >
                  <FiFolder /> <span className="music-add-cat__label">{addCatLabel}</span> <FiChevronDown />
                </button>
                <PortalPop triggerRef={addCatMenuRef} open={addCatOpen} popRef={addCatPopRef}>
                  <div className="music-list-menu__pop cat-pop is-portal" role="menu" onClick={(e) => e.stopPropagation()}>
                    {categories.length === 0 && (
                      <div style={{ padding: '8px 10px', color: '#94a3b8', fontSize: '0.85rem' }}>
                        —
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
                      t={t}
                    />
                    {addCatRootAdding ? (
                      <div className="cat-add-row" style={{ paddingLeft: 8 }}>
                        <input
                          autoFocus
                          className="cat-add-input"
                          placeholder={t('lobbyMusicPage.newCategoryPh')}
                          value={addCatRootName}
                          onChange={(e) => setAddCatRootName(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') doAddCatRootAdd(); if (e.key === 'Escape') { setAddCatRootAdding(false); setAddCatRootName(''); } }}
                        />
                        <button type="button" className="cat-icon-btn cat-icon-btn--primary" onClick={doAddCatRootAdd}><FiCheck /></button>
                        <button type="button" className="cat-icon-btn" onClick={() => { setAddCatRootAdding(false); setAddCatRootName(''); }}><FiX /></button>
                      </div>
                    ) : (
                      <button type="button" className="cat-root-add" onClick={() => setAddCatRootAdding(true)}>
                        <FiPlus /> {t('lobbyMusicPage.addCategory')}
                      </button>
                    )}
                  </div>
                </PortalPop>
              </div>
              <input
                type="text"
                placeholder={t('lobbyMusicPage.urlPh')}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <input
                type="text"
                placeholder={t('lobbyMusicPage.namePh')}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <button
                className="music-btn music-btn--primary"
                onClick={handleAddUrl}
                disabled={checking || !url.trim()}
              >
                <FiLink /> {checking ? t('lobbyMusicPage.checking') : t('lobbyMusicPage.addBtn')}
              </button>
            </div>

            <div className="d-flex flex-wrap align-items-center gap-2 mt-3">
              <button className="music-btn" onClick={() => fileRef.current?.click()}>
                <FiUpload /> {t('lobbyMusicPage.chooseFile')}
              </button>
              <input ref={fileRef} type="file" accept="audio/*" multiple hidden onChange={handleFile} />

              <div className="music-list-menu" ref={listMenuRef}>
                <button
                  className={`music-btn ${listFilter !== 'all' ? 'is-filtered' : ''}`}
                  onClick={() => setListOpen(o => !o)}
                >
                  <FiList /> {t('lobbyMusicPage.category')}: {filterLabel} <FiChevronDown />
                </button>
                <PortalPop triggerRef={listMenuRef} open={listOpen} popRef={listPopRef}>
                  <div className="music-list-menu__pop cat-pop is-portal" role="menu" onClick={(e) => e.stopPropagation()}>
                    <div className={`cat-row cat-row--all ${listFilter === 'all' ? 'is-active' : ''}`}>
                      <span className="cat-caret cat-caret--empty"><FiFolder /></span>
                      <button type="button" className="cat-label" onClick={() => { setListFilter('all'); setListOpen(false); }}>
                        <span className="cat-name">{t('lobbyMusicPage.allCategories')}</span>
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
                      t={t}
                    />
                    {canEdit && (rootAdding ? (
                      <div className="cat-add-row" style={{ paddingLeft: 8 }}>
                        <input
                          autoFocus
                          className="cat-add-input"
                          placeholder={t('lobbyMusicPage.newCategoryPh')}
                          value={rootNewName}
                          onChange={(e) => setRootNewName(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') doRootAdd(); if (e.key === 'Escape') { setRootAdding(false); setRootNewName(''); } }}
                        />
                        <button type="button" className="cat-icon-btn cat-icon-btn--primary" onClick={doRootAdd}><FiCheck /></button>
                        <button type="button" className="cat-icon-btn" onClick={() => { setRootAdding(false); setRootNewName(''); }}><FiX /></button>
                      </div>
                    ) : (
                      <button type="button" className="cat-root-add" onClick={() => setRootAdding(true)}>
                        <FiPlus /> {t('lobbyMusicPage.addCategory')}
                      </button>
                    ))}
                  </div>
                </PortalPop>
              </div>
            </div>
          </fieldset>

          {addStatus && <div style={statusStyle}>{addStatus.message}</div>}
        </Card.Body>
      </Card>

      {/* Track list */}
      <Card className="glass-panel">
        <Card.Body>
          <div className="d-flex align-items-center justify-content-between mb-3 flex-wrap gap-2">
            <div className="fw-semibold d-flex align-items-center gap-2">
              <FiHeadphones /> {t('lobbyMusicPage.listTitle')}
              <Badge bg="secondary" className="ms-1">{displayTracks.length}</Badge>
            </div>
            <div className="text-secondary" style={{ fontSize: '0.85rem' }}>
              <Badge bg="info"><FiEdit3 /> {t('lobbyMusicPage.permission')}</Badge> {t('lobbyMusicPage.permAdminRW')}
            </div>
          </div>

          {displayTracks.length === 0 ? (
            <div className="text-secondary" style={{ fontSize: '0.9rem' }}>
              {tracks.length === 0
                ? t('lobbyMusicPage.empty')
                : t('lobbyMusicPage.emptyFiltered', { name: filterLabel })}
            </div>
          ) : (
            <ul className="list-unstyled mb-0" style={{ display: 'grid', gap: 8 }}>
              {displayTracks.map((tr, i) => {
                const isCurrent = currentTrack?.id === tr.id;
                return (
                  <li
                    key={tr.id}
                    className="d-flex align-items-center gap-2"
                    style={{
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--border-color)',
                      background: isCurrent ? 'rgba(99,102,241,0.12)' : 'rgba(255,255,255,0.02)',
                    }}
                  >
                    <span className="text-secondary" style={{ width: 28, textAlign: 'right', fontSize: '0.85rem' }}>
                      {tr.order ?? i + 1}
                    </span>
                    <div className="flex-grow-1" style={{ minWidth: 0 }}>
                      <div className="text-truncate" title={tr.name}>{tr.name}</div>
                      <div className="text-secondary text-truncate" style={{ fontSize: '0.78rem' }}>
                        {catNameForTrack(tr)}
                        {tr.kind ? ` · ${tr.kind}` : ''}
                      </div>
                    </div>
                    <button
                      className={`music-btn ${isCurrent && isPlaying ? 'music-btn--primary' : ''}`}
                      onClick={() => { if (isCurrent) togglePlay(); else playTrack(tr.id); }}
                      title={isCurrent && isPlaying ? t('lobbyMusicPage.pause') : t('lobbyMusicPage.play')}
                    >
                      {isCurrent && isPlaying ? <FiPause /> : <FiPlay />}
                    </button>
                    {canEdit && (
                      <button
                        className="music-btn music-btn--danger"
                        onClick={() => removeTrack(tr.id)}
                        title={t('lobbyMusicPage.remove')}
                      >
                        <FiTrash2 />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <hr className="my-3" style={{ borderColor: 'var(--border-color)' }} />
          <ul className="mb-0 text-secondary" style={{ fontSize: '0.85rem', lineHeight: 1.7 }}>
            <li>{t('lobbyMusicPage.tips.a')}</li>
            <li>{t('lobbyMusicPage.tips.b')}</li>
            <li>{t('lobbyMusicPage.tips.c')}</li>
            <li>{t('lobbyMusicPage.tips.d')}</li>
          </ul>
        </Card.Body>
      </Card>
    </AppLayout>
  );
};

export default LobbyMusicPage;
