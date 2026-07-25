import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Navbar, Container, Nav, Dropdown, Badge, Button } from 'react-bootstrap';
import { FiSun, FiMoon, FiGlobe, FiBell, FiUser, FiSettings, FiLogOut, FiMenu, FiCheckCircle, FiXCircle, FiCloudSnow } from 'react-icons/fi';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';
import { useNavigate, Link } from 'react-router-dom';
import api from '../../api/axios';
import useRealtime from '../../hooks/useRealtime';
import { useBee } from '../../context/BeeContext';

const LANG_LABELS = {
  en: 'English (EN)',
  vi: 'Tiếng Việt (VI)',
  zh: '中文 (ZH)',
  ko: '한국어 (KO)',
};

const NOTIF_STORE_MAX = 30;

const notifStorageKey = (userId) => `notifications:${userId || 'anon'}`;
const readStorageKey = (userId) => `notifications:${userId || 'anon'}:lastRead`;

const loadNotifs = (userId) => {
  try {
    const raw = localStorage.getItem(notifStorageKey(userId));
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch (_) { return []; }
};
const saveNotifs = (userId, list) => {
  try { localStorage.setItem(notifStorageKey(userId), JSON.stringify(list.slice(0, NOTIF_STORE_MAX))); } catch (_) {}
};

const TopNavbar = ({ onToggleSidebar, snowOn, onToggleSnow }) => {
  const { user, logout, isAdmin } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { language, setLanguage, t, supported } = useLanguage();
  const navigate = useNavigate();
  const bee = useBee();

  const uid = user?._id || user?.id;

  // Admin: pending access-request count (polled)
  const [pendingCount, setPendingCount] = useState(0);
  const fetchPendingCount = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const response = await api.get('/access-requests/pending/count');
      if (response.data.success) setPendingCount(response.data.count);
    } catch (_) {}
  }, [isAdmin]);

  useEffect(() => {
    fetchPendingCount();
    if (!isAdmin) return;
    const interval = setInterval(fetchPendingCount, 30000);
    return () => clearInterval(interval);
  }, [user, fetchPendingCount, isAdmin]);

  // Notifications (per-user, realtime, localStorage backed)
  const [notifs, setNotifs] = useState(() => loadNotifs(uid));
  const [lastRead, setLastRead] = useState(() => {
    const v = localStorage.getItem(readStorageKey(uid));
    return v ? Number(v) : 0;
  });

  useEffect(() => {
    setNotifs(loadNotifs(uid));
    const v = localStorage.getItem(readStorageKey(uid));
    setLastRead(v ? Number(v) : 0);
  }, [uid]);

  // Realtime: receive per-user notify events
  useRealtime({
    notify: (payload) => {
      if (!payload) return;
      const item = { ...payload, id: payload.id || String(Date.now()), createdAt: payload.createdAt || new Date().toISOString() };
      setNotifs((prev) => {
        const next = [item, ...prev].slice(0, NOTIF_STORE_MAX);
        saveNotifs(uid, next);
        return next;
      });
    },
    // Admin extra: increment pending count on new request event
    'access:changed': (payload) => {
      if (!isAdmin) return;
      if (payload?.status === 'pending') setPendingCount((c) => c + 1);
      else fetchPendingCount();
    },
  }, [uid, isAdmin, fetchPendingCount]);

  const unreadCount = useMemo(
    () => notifs.filter((n) => new Date(n.createdAt).getTime() > lastRead).length,
    [notifs, lastRead]
  );

  const bellCount = isAdmin ? pendingCount + unreadCount : unreadCount;

  const markAllRead = () => {
    const now = Date.now();
    setLastRead(now);
    try { localStorage.setItem(readStorageKey(uid), String(now)); } catch (_) {}
  };

  const clearAll = () => {
    setNotifs([]);
    saveNotifs(uid, []);
    markAllRead();
  };

  const handleLanguageChange = (lang) => {
    setLanguage(lang);
    api.put('/users/profile', { language: lang }).catch(() => {});
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const notifLabel = (n) => {
    if (n.type === 'access_approved') return t('notifications.accessApproved') || 'Yêu cầu quyền của bạn đã được duyệt';
    if (n.type === 'access_rejected') return t('notifications.accessRejected') || 'Yêu cầu quyền của bạn đã bị từ chối';
    if (n.type === 'access_revoked') {
      const base = t('notifications.accessRevoked') || 'Quyền truy cập của bạn đã bị thu hồi';
      return n.reason ? `${base} - ${n.reason}` : base;
    }
    return n.message || t('notifications.default') || 'Thông báo mới';
  };
  const notifIcon = (n) => {
    if (n.type === 'access_approved') return <FiCheckCircle className="text-success" />;
    if (n.type === 'access_rejected') return <FiXCircle className="text-danger" />;
    if (n.type === 'access_revoked') return <FiXCircle className="text-danger" />;
    return <FiBell />;
  };

  const openAndMarkRead = (n) => {
    markAllRead();
    // Mọi thông báo (kể cả yêu cầu quyền, đã duyệt, thu hồi...) đều được
    // chuyển hướng về Hộp thư người dùng (trang Thông báo → tab Trực tiếp)
    // để user xem đầy đủ nội dung/hình ảnh/icon đi kèm ngay trong hộp thư.
    if (n?.type?.startsWith('access_')) {
      navigate('/notifications');
    } else if (isAdmin) {
      navigate('/notifications');
    } else {
      navigate('/notifications');
    }
  };

  return (
    <Navbar expand="lg" className="glass-panel py-2 px-3 fixed-top" style={{ height: 'var(--navbar-height)', zIndex: 1030 }}>
      <Container fluid className="px-0 d-flex justify-content-between align-items-center">
        <div className="d-flex align-items-center">
          <Button variant="link" className="text-secondary p-0 me-3 d-lg-none" onClick={onToggleSidebar}>
            <FiMenu className="fs-3" />
          </Button>
          <Navbar.Brand as={Link} to="/" className="d-flex align-items-center gap-2">
            <img src="/logo.png" alt="Manage Account VIP" style={{ width: 34, height: 34, objectFit: 'contain' }} />
            <span className="fw-extrabold text-gradient" style={{ fontFamily: 'var(--font-heading)', fontSize: '1.25rem', letterSpacing: '0.5px' }}>
              {t('common.appName')}
            </span>
          </Navbar.Brand>
        </div>

        <Nav className="flex-row align-items-center gap-2 gap-md-3">
          <Button
            variant="link"
            className={`p-2 rounded-circle d-flex align-items-center justify-content-center bee-toggle-btn ${bee.visible ? 'is-on' : 'text-secondary'}`}
            onClick={bee.toggle}
            style={{ width: '40px', height: '40px' }}
            title={bee.visible ? 'Ẩn Bee' : 'Hiện Bee'}
            aria-pressed={bee.visible}
          >
            <img src="/bee-pixel.png" alt="Bee" style={{ width: 22, height: 22, imageRendering: 'pixelated' }} />
          </Button>
          {typeof onToggleSnow === 'function' && (
            <Button
              variant="link"
              className={`p-2 rounded-circle d-flex align-items-center justify-content-center ${snowOn ? 'text-info' : 'text-secondary'}`}
              onClick={onToggleSnow}
              style={{ width: '40px', height: '40px' }}
              title={snowOn ? (t('snow.off') || 'Tắt tuyết rơi') : (t('snow.on') || 'Bật tuyết rơi')}
              aria-pressed={!!snowOn}
            >
              <FiCloudSnow className="fs-5" />
            </Button>
          )}

          <Button
            variant="link"
            className="text-secondary p-2 rounded-circle d-flex align-items-center justify-content-center"
            onClick={toggleTheme}
            style={{ width: '40px', height: '40px' }}
            title={theme === 'light' ? t('settings.darkMode') : t('settings.lightMode')}
          >
            {theme === 'light' ? <FiMoon className="fs-5" /> : <FiSun className="fs-5" />}
          </Button>

          <Dropdown align="end">
            <Dropdown.Toggle
              variant="link"
              className="text-secondary p-2 rounded-circle d-flex align-items-center justify-content-center border-0 shadow-none dropdown-no-caret"
              style={{ width: '40px', height: '40px' }}
              title={t('settings.lang')}
            >
              <FiGlobe className="fs-5" />
            </Dropdown.Toggle>
            <Dropdown.Menu className="mt-2">
              {supported.map((code) => (
                <Dropdown.Item key={code} onClick={() => handleLanguageChange(code)} active={language === code}>
                  {LANG_LABELS[code]}
                </Dropdown.Item>
              ))}
            </Dropdown.Menu>
          </Dropdown>

          {/* Bell — for everyone */}
          <Dropdown align="end" onToggle={(open) => { if (open) markAllRead(); }}>
            <Dropdown.Toggle
              variant="link"
              className="position-relative p-2 rounded-circle d-flex align-items-center justify-content-center text-secondary border-0 shadow-none dropdown-no-caret"
              style={{ width: '40px', height: '40px' }}
              title={t('nav.notifications') || 'Thông báo'}
            >
              <FiBell className="fs-5" />
              {bellCount > 0 && (
                <Badge
                  bg="danger"
                  pill
                  className="position-absolute top-0 end-0 mt-1 me-1 d-flex align-items-center justify-content-center"
                  style={{ fontSize: '0.65rem', minWidth: '18px', height: '18px', padding: '0 4px' }}
                >
                  {bellCount > 99 ? '99+' : bellCount}
                </Badge>
              )}
            </Dropdown.Toggle>
            <Dropdown.Menu className="mt-2 shadow" style={{ minWidth: '320px', maxWidth: '380px' }}>
              <div className="px-3 py-2 border-bottom d-flex justify-content-between align-items-center">
                <strong>{t('nav.notifications') || 'Thông báo'}</strong>
                {notifs.length > 0 && (
                  <button className="btn btn-sm btn-link p-0 text-decoration-none" onClick={clearAll}>
                    {t('notifications.clearAll') || 'Xoá tất cả'}
                  </button>
                )}
              </div>

              {isAdmin && (
                <Dropdown.Item as={Link} to="/access-requests" onClick={markAllRead}
                  className="d-flex align-items-center gap-2 py-2 border-bottom">
                  <FiBell className="text-primary" />
                  <span className="flex-grow-1">{t('nav.accessRequests')}</span>
                  {pendingCount > 0 && <Badge bg="danger" pill>{pendingCount}</Badge>}
                </Dropdown.Item>
              )}

              <div style={{ maxHeight: '360px', overflowY: 'auto' }}>
                {notifs.length === 0 ? (
                  <div className="text-center text-muted small py-4">
                    {t('notifications.empty') || 'Chưa có thông báo nào'}
                  </div>
                ) : notifs.map((n) => (
                  <Dropdown.Item
                    key={n.id}
                    onClick={() => openAndMarkRead(n)}
                    className="d-flex align-items-start gap-2 py-2"
                  >
                    <span className="fs-5 mt-1">{notifIcon(n)}</span>
                    <span className="flex-grow-1">
                      <div className="small fw-semibold">{notifLabel(n)}</div>
                      <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                        {new Date(n.createdAt).toLocaleString()}
                      </div>
                    </span>
                  </Dropdown.Item>
                ))}
              </div>
            </Dropdown.Menu>
          </Dropdown>

          <Dropdown align="end">
            <Dropdown.Toggle
              variant="link"
              className="d-flex align-items-center gap-2 p-1 border-0 shadow-none text-decoration-none dropdown-no-caret"
            >
              {user?.avatar ? (
                <img src={user.avatar} alt={user.displayName} className="rounded-circle border"
                  style={{ width: '36px', height: '36px', objectFit: 'cover' }} />
              ) : (
                <div className="rounded-circle bg-primary-subtle text-primary fw-bold d-flex align-items-center justify-content-center border"
                  style={{ width: '36px', height: '36px', fontFamily: 'var(--font-heading)' }}>
                  {user?.displayName?.charAt(0).toUpperCase() || 'U'}
                </div>
              )}
              <span className={`fw-semibold d-none d-md-inline ${isAdmin ? 'author-name--admin' : 'text-secondary'}`} style={{ fontSize: '0.9rem' }}>
                {user?.displayName}
              </span>
            </Dropdown.Toggle>
            <Dropdown.Menu className="mt-2" style={{ minWidth: '220px' }}>
              <div className="px-3 py-2 border-bottom">
                <div className={`fw-bold text-truncate ${isAdmin ? 'author-name--admin' : ''}`}>{user?.displayName}</div>
                <div className="text-muted small text-truncate">{user?.email}</div>
                <Badge bg={isAdmin ? 'primary' : 'secondary'} className="mt-1">
                  {isAdmin ? t('common.admin') : t('common.vipUser')}
                </Badge>
              </div>
              <Dropdown.Item as={Link} to="/profile" className="d-flex align-items-center gap-2 py-2">
                <FiUser /> {t('nav.profile')}
              </Dropdown.Item>
              <Dropdown.Item as={Link} to="/settings" className="d-flex align-items-center gap-2 py-2">
                <FiSettings /> {t('nav.settings')}
              </Dropdown.Item>
              <Dropdown.Divider />
              <Dropdown.Item onClick={handleLogout} className="d-flex align-items-center gap-2 py-2 text-danger">
                <FiLogOut /> {t('auth.logout')}
              </Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown>
        </Nav>
      </Container>
    </Navbar>
  );
};

export default TopNavbar;
