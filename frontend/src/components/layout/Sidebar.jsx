/**
 * Sidebar.jsx — thêm mục "AI Settings" cho Bee.
 */
import React, { useEffect, useState } from 'react';
import { Nav } from 'react-bootstrap';
import { Link, useLocation } from 'react-router-dom';
import { FiGrid, FiLock, FiUsers, FiSettings, FiUser, FiInbox, FiFileText, FiBell, FiHeadphones, FiZap } from 'react-icons/fi';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { messagesApi } from '../../api/messages';
import useRealtime from '../../hooks/useRealtime';

const Sidebar = ({ onHide }) => {
  const { isAdmin } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();

  const isActive = (path) => location.pathname === path;

  const [unread, setUnread] = useState({ broadcast: 0, direct: 0 });
  const refreshUnread = async () => {
    try { const r = await messagesApi.unreadCount(); setUnread({ broadcast: r.broadcast || 0, direct: r.direct || 0 }); }
    catch (_) { /* silent */ }
  };
  useEffect(() => { refreshUnread(); }, [location.pathname]);
  useRealtime({ 'message:new': () => refreshUnread() }, []);
  const totalUnread = (unread.broadcast || 0) + (unread.direct || 0);

  const navItems = [
    { path: '/dashboard', label: t('nav.dashboard'), icon: <FiGrid /> },
    { path: '/my-vault', label: t('nav.myVault'), icon: <FiInbox /> },
    { path: '/notifications', label: t('nav.notifications'), icon: <FiBell />, badge: totalUnread },
    { path: '/access-requests', label: t('nav.accessRequests'), icon: <FiLock /> },
    { path: '/users', label: t('nav.users'), icon: <FiUsers /> },
  ];
  if (isAdmin) {
    navItems.push({ path: '/audit-logs', label: t('nav.auditLogs'), icon: <FiFileText /> });
    navItems.push({ path: '/cloudinary', label: t('nav.cloudinary'), icon: <FiFileText /> });
    navItems.push({ path: '/lobby-music', label: t('nav.lobbyMusic'), icon: <FiHeadphones /> });
  }
  navItems.push(
    { path: '/profile', label: t('nav.profile'), icon: <FiUser /> },
    { path: '/ai-settings', label: t('nav.aiSettings'), icon: <FiZap /> },
    { path: '/settings', label: t('nav.settings'), icon: <FiSettings /> },
  );

  return (
    <div
      className="glass-panel sidebar-container fixed-top h-100"
      style={{
        width: 'var(--sidebar-width)',
        top: 'var(--navbar-height)',
        zIndex: 1020,
        borderRight: '1px solid var(--border-color)',
        borderRadius: 0,
      }}
    >
      <div className="py-4 px-3">
        <Nav className="flex-column gap-2">
          {navItems.map((item) => {
            const active = isActive(item.path);
            return (
              <Nav.Link
                key={item.path}
                as={Link}
                to={item.path}
                onClick={onHide}
                className={`d-flex align-items-center gap-3 px-3 py-3 rounded ${
                  active ? 'text-white btn-gradient-primary fw-semibold shadow-sm' : 'text-secondary'
                }`}
                style={{
                  fontSize: '0.95rem',
                  fontFamily: 'var(--font-heading)',
                  transition: 'background 0.2s ease, color 0.2s ease',
                }}
              >
                <span className="fs-5 d-flex align-items-center">{item.icon}</span>
                <span>{item.label}</span>
                {item.badge > 0 && <span className="nav-unread-badge">{item.badge > 99 ? '99+' : item.badge}</span>}
              </Nav.Link>
            );
          })}
        </Nav>
      </div>
    </div>
  );
};

export default Sidebar;
