import React from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import LoginPage from './pages/LoginPage';
import OAuthCallbackPage from './pages/OAuthCallbackPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import DashboardPage from './pages/DashboardPage';
import ServiceDetailPage from './pages/ServiceDetailPage';
import SettingsPage from './pages/SettingsPage';
import ProfilePage from './pages/ProfilePage';
import UsersPage from './pages/UsersPage';
import AuditLogsPage from './pages/AuditLogsPage';
import AccessRequestsPage from './pages/AccessRequestsPage';
import MyVaultPage from './pages/MyVaultPage';
import NotificationsPage from './pages/NotificationsPage';
import CloudinaryAdminPage from './pages/CloudinaryAdminPage';
import LobbyMusicPage from './pages/LobbyMusicPage';
import ProtectedRoute from './components/auth/ProtectedRoute';
import AiSettingsPage from './pages/AiSettingsPage';
import RouteErrorBoundary from './components/common/RouteErrorBoundary';
import useModalBackdropCleanup from './hooks/useModalBackdropCleanup';

// Wrap page + protection + route-level error boundary để 1 page crash
// không kéo sập cả app.
const wrap = (Page, { admin = false, protectedRoute = true } = {}) => {
  const content = <RouteErrorBoundary><Page /></RouteErrorBoundary>;
  if (!protectedRoute) return content;
  return <ProtectedRoute adminOnly={admin}>{content}</ProtectedRoute>;
};

const App = () => {
  useModalBackdropCleanup();
  return (
    <HashRouter>
      <Routes>
        {/* Public */}
        <Route path="/login" element={wrap(LoginPage, { protectedRoute: false })} />
        <Route path="/register" element={wrap(RegisterPage, { protectedRoute: false })} />
        <Route path="/oauth/callback" element={wrap(OAuthCallbackPage, { protectedRoute: false })} />
        <Route path="/forgot-password" element={wrap(ForgotPasswordPage, { protectedRoute: false })} />

        {/* Protected */}
        <Route path="/dashboard" element={wrap(DashboardPage)} />
        <Route path="/services/:id" element={wrap(ServiceDetailPage)} />
        <Route path="/settings" element={wrap(SettingsPage)} />
        <Route path="/ai-settings" element={wrap(AiSettingsPage)} />
        <Route path="/profile" element={wrap(ProfilePage)} />
        <Route path="/my-vault" element={wrap(MyVaultPage)} />
        <Route path="/notifications" element={wrap(NotificationsPage)} />
        <Route path="/access-requests" element={wrap(AccessRequestsPage)} />
        <Route path="/audit-logs" element={wrap(AuditLogsPage, { admin: true })} />
        <Route path="/cloudinary" element={wrap(CloudinaryAdminPage, { admin: true })} />
        <Route path="/lobby-music" element={wrap(LobbyMusicPage, { admin: true })} />
        {/* /users mở cho mọi user đã đăng nhập; controller BE mask dữ liệu
            nhạy cảm cho non-admin và ẩn hoàn toàn tài khoản admin. */}
        <Route path="/users" element={wrap(UsersPage)} />


        {/* Fallbacks */}
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </HashRouter>
  );
};

export default App;
