import React, { createContext, useState, useEffect, useContext } from 'react';
import api from '../api/axios';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = async () => {
    // Safety fallback: dù request treo cỡ nào cũng thoát trạng thái loading
    const safety = setTimeout(() => setLoading(false), 20000);
    try {
      const response = await api.get('/auth/me', { timeout: 15000 });
      if (response.data.success) setUser(response.data.user);
    } catch (err) {
      setUser(null);
      localStorage.removeItem('token');
    } finally {
      clearTimeout(safety);
      setLoading(false);
    }
  };

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) fetchProfile();
    else setLoading(false);

    const handleLogoutEvent = () => setUser(null);
    window.addEventListener('auth-logout', handleLogoutEvent);
    return () => window.removeEventListener('auth-logout', handleLogoutEvent);
  }, []);

  const handleError = (err, fallback) => ({
    success: false,
    message:
      (err.response?.data?.errors && err.response.data.errors.join(', ')) ||
      err.response?.data?.message ||
      fallback,
  });

  // --- Login (2-step) ---
  const login = async (email, password, captcha = null) => {
    try {
      const payload = { email, password };
      if (captcha && captcha.token && captcha.answer) {
        payload.captchaToken = captcha.token;
        payload.captchaAnswer = captcha.answer;
      }
      const response = await api.post('/auth/login', payload);
      if (response.data.success) {
        return {
          success: true,
          needsOtp: !!response.data.needsOtp,
          email: response.data.email || email,
          message: response.data.message,
          ttlMinutes: response.data.ttlMinutes,
          resendCooldownSeconds: response.data.resendCooldownSeconds,
        };
      }
      return {
        success: false,
        message: response.data.message,
        needsCaptcha: !!response.data.needsCaptcha,
      };
    } catch (err) {
      const data = err?.response?.data || {};
      const status = err?.response?.status;
      if (status === 428 || data.needsCaptcha) {
        return {
          success: false,
          needsCaptcha: true,
          message: data.message || 'Vui lòng xác thực CAPTCHA để tiếp tục.',
        };
      }
      if (data.code === 'ACCOUNT_LOCKED') {
        return {
          success: false,
          code: 'ACCOUNT_LOCKED',
          message: data.message,
          lockReason: data.lockReason || '',
          lockedAt: data.lockedAt || null,
          lockedEmail: data.email || email,
          lockedDisplayName: data.displayName || '',
        };
      }
      return {
        ...handleError(err, 'Đăng nhập thất bại. Vui lòng kiểm tra lại.'),
        needsCaptcha: !!data.needsCaptcha,
      };
    }
  };

  // Yêu cầu 1 CAPTCHA mới từ server.
  const fetchCaptcha = async () => {
    try {
      const r = await api.get('/auth/captcha');
      return { success: true, token: r.data.token, question: r.data.question, expiresIn: r.data.expiresIn };
    } catch (err) {
      return { success: false, message: err?.response?.data?.message || 'Không tải được CAPTCHA.' };
    }
  };

  const verifyLoginOtp = async (email, code) => {
    try {
      const response = await api.post('/auth/login/verify-otp', { email, code });
      if (response.data.success) {
        localStorage.setItem('token', response.data.accessToken);
        setUser(response.data.user);
        return { success: true };
      }
      return { success: false, message: response.data.message };
    } catch (err) {
      const data = err?.response?.data || {};
      if (data.code === 'ACCOUNT_LOCKED') {
        return {
          success: false,
          code: 'ACCOUNT_LOCKED',
          message: data.message,
          lockReason: data.lockReason || '',
          lockedAt: data.lockedAt || null,
          lockedEmail: data.email || email,
          lockedDisplayName: data.displayName || '',
        };
      }
      return handleError(err, 'Xác thực OTP thất bại.');
    }
  };

  const resendLoginOtp = async (email) => {
    try {
      const response = await api.post('/auth/login/resend-otp', { email });
      return {
        success: response.data.success,
        message: response.data.message,
        resendCooldownSeconds: response.data.resendCooldownSeconds,
      };
    } catch (err) {
      return handleError(err, 'Không thể gửi lại OTP.');
    }
  };

  // --- Register (2-step) ---
  const register = async (email, password, displayName) => {
    try {
      const response = await api.post('/auth/register/request-otp', { email, password, displayName });
      return {
        success: response.data.success,
        email: response.data.email || email,
        message: response.data.message,
        ttlMinutes: response.data.ttlMinutes,
        resendCooldownSeconds: response.data.resendCooldownSeconds,
      };
    } catch (err) {
      return handleError(err, 'Đăng ký thất bại.');
    }
  };

  const verifyRegisterOtp = async (email, code) => {
    try {
      const response = await api.post('/auth/register/verify-otp', { email, code });
      return { success: response.data.success, message: response.data.message };
    } catch (err) {
      return handleError(err, 'Xác thực OTP thất bại.');
    }
  };

  // --- Forgot password ---
  const requestPasswordReset = async (email) => {
    try {
      const response = await api.post('/auth/forgot-password', { email });
      return {
        success: response.data.success,
        email: response.data.email || email,
        message: response.data.message,
        ttlMinutes: response.data.ttlMinutes,
        resendCooldownSeconds: response.data.resendCooldownSeconds,
      };
    } catch (err) {
      return handleError(err, 'Không thể gửi OTP đặt lại mật khẩu.');
    }
  };

  const checkEmailExists = async (email) => {
    try {
      const response = await api.post('/auth/check-email', { email });
      return { success: response.data.success, exists: !!response.data.exists };
    } catch (err) {
      return handleError(err, 'Không thể kiểm tra email.');
    }
  };

  const verifyResetOtp = async (email, code) => {
    try {
      const response = await api.post('/auth/reset-password/verify-otp', { email, code });
      return {
        success: response.data.success,
        resetTicket: response.data.resetTicket,
        message: response.data.message,
      };
    } catch (err) {
      return handleError(err, 'Xác thực OTP thất bại.');
    }
  };

  const resetPassword = async (email, codeOrTicket, newPassword) => {
    try {
      const payload = { email, newPassword };
      // Nếu chuỗi dài (JWT) -> resetTicket; ngược lại giữ tương thích với code 6 số.
      if (typeof codeOrTicket === 'string' && codeOrTicket.length > 20) {
        payload.resetTicket = codeOrTicket;
      } else {
        payload.code = codeOrTicket;
      }
      const response = await api.post('/auth/reset-password', payload);
      return { success: response.data.success, message: response.data.message };
    } catch (err) {
      return handleError(err, 'Đặt lại mật khẩu thất bại.');
    }
  };

  const logout = async () => {
    try { await api.post('/auth/logout'); } catch (_) { /* ignore */ }
    finally { localStorage.removeItem('token'); setUser(null); }
  };

  const updateUserProfile = (updatedUser) => setUser(updatedUser);

  const isAdmin = user && user.role === 'admin';
  const canUseProjects = !!(isAdmin || user?.permissions?.canUseProjects);

  return (
    <AuthContext.Provider
      value={{
        user, loading,
        login, verifyLoginOtp, resendLoginOtp, fetchCaptcha,
        register, verifyRegisterOtp,
        requestPasswordReset, resetPassword, checkEmailExists, verifyResetOtp,
        logout,
        isAdmin, canUseProjects,
        updateUserProfile,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
