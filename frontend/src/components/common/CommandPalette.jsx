import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Form } from 'react-bootstrap';
import { useNavigate } from 'react-router-dom';
import {
  FiGrid, FiInbox, FiLock, FiUsers, FiUser, FiSettings, FiFileText,
  FiSun, FiMoon, FiLogOut, FiSearch, FiGlobe, FiPlus
} from 'react-icons/fi';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';

/**
 * Global Command Palette (Ctrl/Cmd + K).
 * - Fuzzy search theo label + keywords + section
 * - Điều hướng nhanh, chuyển theme, đổi ngôn ngữ, đăng xuất
 * - Có thể mở rộng thêm action tuỳ ý bằng cách push vào mảng `actions`
 */
const CommandPalette = () => {
  const [show, setShow] = useState(false);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const navigate = useNavigate();
  const { isAdmin, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { language, setLanguage, supported, t } = useLanguage();

  // ---- Register global hotkey Ctrl/Cmd + K, and `?` for help elsewhere ----
  useEffect(() => {
    const onKey = (e) => {
      const isMac = navigator.platform.toUpperCase().includes('MAC');
      const mod = isMac ? e.metaKey : e.ctrlKey;
      const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')
        || document.activeElement?.isContentEditable;

      if (mod && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setShow((s) => !s);
      } else if (e.key === 'Escape' && show) {
        setShow(false);
      } else if (!inField && e.key === '/') {
        // "/" mở palette (giống nhiều app phổ biến)
        e.preventDefault();
        setShow(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [show]);

  useEffect(() => {
    if (show) {
      setQuery('');
      setCursor(0);
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [show]);

  // ---- Build actions ----
  const actions = useMemo(() => {
    const nav = (path) => () => { setShow(false); navigate(path); };
    const list = [
      { section: 'Điều hướng', label: 'Dashboard', keywords: 'trang chu home', icon: <FiGrid />, run: nav('/dashboard') },
      { section: 'Điều hướng', label: t('nav.myVault'), keywords: 'my vault accounts', icon: <FiInbox />, run: nav('/my-vault') },
      { section: 'Điều hướng', label: 'Yêu cầu truy cập', keywords: 'access requests', icon: <FiLock />, run: nav('/access-requests') },
      { section: 'Điều hướng', label: 'Hồ sơ cá nhân', keywords: 'profile', icon: <FiUser />, run: nav('/profile') },
      { section: 'Điều hướng', label: 'Cài đặt', keywords: 'settings preferences', icon: <FiSettings />, run: nav('/settings') },
    ];
    if (isAdmin) {
      list.push(
        { section: 'Quản trị', label: 'Người dùng', keywords: 'users admin', icon: <FiUsers />, run: nav('/users') },
        { section: 'Quản trị', label: 'Nhật ký hoạt động', keywords: 'audit logs history', icon: <FiFileText />, run: nav('/audit-logs') },
      );
    }
    list.push(
      { section: 'Hành động', label: `Chuyển sang chế độ ${theme === 'dark' ? 'sáng' : 'tối'}`, keywords: 'theme dark light mode', icon: theme === 'dark' ? <FiSun /> : <FiMoon />, run: () => { toggleTheme(); setShow(false); } },
      ...supported.map((lng) => ({
        section: 'Ngôn ngữ',
        label: `Đổi ngôn ngữ: ${lng.toUpperCase()}`,
        keywords: `language ${lng}`,
        icon: <FiGlobe />,
        active: lng === language,
        run: () => { setLanguage(lng); setShow(false); },
      })),
      { section: 'Tài khoản', label: 'Đăng xuất', keywords: 'logout signout', icon: <FiLogOut />, run: () => { setShow(false); logout(); navigate('/login'); } },
    );
    return list;
  }, [isAdmin, navigate, theme, toggleTheme, supported, language, setLanguage, logout]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((a) => (a.label + ' ' + (a.keywords || '') + ' ' + a.section).toLowerCase().includes(q));
  }, [query, actions]);

  useEffect(() => { setCursor(0); }, [query]);

  const handleKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(c + 1, filtered.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); filtered[cursor]?.run(); }
  };

  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-idx="${cursor}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  // Group by section giữ nguyên thứ tự
  const grouped = useMemo(() => {
    const map = new Map();
    filtered.forEach((a, i) => {
      if (!map.has(a.section)) map.set(a.section, []);
      map.get(a.section).push({ ...a, _idx: i });
    });
    return Array.from(map.entries());
  }, [filtered]);

  return (
    <Modal show={show} onHide={() => setShow(false)} centered contentClassName="cmdk-modal" backdropClassName="cmdk-backdrop">
      <div className="cmdk-wrap">
        <div className="cmdk-input-row">
          <FiSearch className="cmdk-icon" />
          <Form.Control
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKey}
            placeholder="Gõ để tìm trang hoặc lệnh... (↑↓ chọn, Enter chạy, Esc đóng)"
            className="cmdk-input"
            autoComplete="off"
          />
          <kbd className="cmdk-kbd">ESC</kbd>
        </div>
        <div className="cmdk-list" ref={listRef}>
          {grouped.length === 0 && (
            <div className="cmdk-empty">Không tìm thấy lệnh phù hợp.</div>
          )}
          {grouped.map(([section, items]) => (
            <div key={section} className="cmdk-group">
              <div className="cmdk-group-title">{section}</div>
              {items.map((a) => (
                <button
                  type="button"
                  key={a._idx + a.label}
                  data-idx={a._idx}
                  className={`cmdk-item ${a._idx === cursor ? 'active' : ''}`}
                  onMouseEnter={() => setCursor(a._idx)}
                  onClick={a.run}
                >
                  <span className="cmdk-item-icon">{a.icon}</span>
                  <span className="cmdk-item-label">{a.label}</span>
                  {a.active && <span className="cmdk-item-badge">Hiện tại</span>}
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="cmdk-footer">
          <span><kbd>Ctrl</kbd>+<kbd>K</kbd> để mở/đóng</span>
          <span><kbd>?</kbd> xem phím tắt</span>
        </div>
      </div>
    </Modal>
  );
};

export default CommandPalette;
