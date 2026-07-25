import React, { useState } from 'react';
import { Container, Row, Col, Card, Form, Button } from 'react-bootstrap';
import { FiSliders, FiSun, FiMoon, FiImage, FiEdit2, FiZap } from 'react-icons/fi';
import AppLayout from '../components/layout/AppLayout';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import ToastNotification from '../components/common/ToastNotification';
import LivePill from '../components/common/LivePill';
import AvatarCropper from '../components/common/AvatarCropper';
import api from '../api/axios';
import { uploadToCloudinary } from '../api/cloudinary';
import BannerEditModal from '../components/banner/BannerEditModal';
import { loadBanner, saveBanner } from '../components/banner/bannerStore';

const LANG_LABELS = {
  en: 'English (EN)',
  vi: 'Tiếng Việt (VI)',
  zh: '中文 (ZH)',
  ko: '한국어 (KO)',
};

const SettingsPage = () => {
  const { t, language, setLanguage, supported } = useLanguage();
  const { theme, setTheme } = useTheme();
  const { user, updateUserProfile } = useAuth();

  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [showBannerEdit, setShowBannerEdit] = useState(false);
  const [bannerCfg, setBannerCfg] = useState(loadBanner);
  const isAdminUser = user?.role === 'admin' || user?.isAdmin;
  const toggleBannerEnabled = (enabled) => {
    const next = { ...bannerCfg, enabled };
    setBannerCfg(next);
    saveBanner(next);
  };

  const handleLanguageChange = (lang) => {
    setLanguage(lang);
    setToast({ show: true, message: t('settings.langChanged'), type: 'success' });
    api.put('/users/profile', { language: lang }).catch(() => {});
  };

  const handleThemeChange = (newTheme) => {
    setTheme(newTheme);
    setToast({ show: true, message: t('settings.themeChanged'), type: 'success' });
    api.put('/users/profile', { theme: newTheme }).catch(() => {});
  };

  const handleAvatarApply = async (dataUrl) => {
    // Bước 1: convert dataUrl -> Blob -> File
    // Bước 2: upload thẳng lên Cloudinary (không lưu base64 vào Mongo).
    // Bước 3: gọi API cập nhật `avatar` = secure_url.
    setSavingAvatar(true);
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const ext = (blob.type && blob.type.split('/')[1]) || 'png';
      const file = new File([blob], `avatar-${Date.now()}.${ext}`, { type: blob.type || 'image/png' });
      const att = await uploadToCloudinary(file, { folder: 'avatars' });
      if (!att?.url) throw new Error(t('toast.avatarRejected') || 'Upload thất bại');
      const res = await api.put('/users/profile', { avatar: att.url });
      if (!res.data?.success) {
        throw new Error(res.data?.message || t('toast.avatarRejected'));
      }
      updateUserProfile(res.data.user);
      setToast({ show: true, message: t('toast.avatarUpdated'), type: 'success' });
    } catch (err) {
      const msg = err?.response?.data?.message
        || (err?.response?.status === 413 ? t('toast.avatarTooBig') : null)
        || err?.message
        || t('toast.avatarFailed');
      throw new Error(msg);
    } finally {
      setSavingAvatar(false);
    }
  };

  return (
    <AppLayout>
      <ToastNotification
        show={toast.show}
        onClose={() => setToast({ ...toast, show: false })}
        message={toast.message}
        type={toast.type}
      />
      <Container fluid className="px-0">
        <div className="mb-4">
          <div className="d-flex align-items-center gap-2 mb-1">
            <h2 className="h4 fw-extrabold mb-0" style={{ fontFamily: 'var(--font-heading)' }}>
              {t('settings.title')}
            </h2>
            <LivePill variant="sky" />
          </div>
          <p className="text-secondary small mb-0">{t('settings.subtitle')}</p>
        </div>

        <Row className="g-4">
          <Col md={6}>
            <Card className="glass-panel border-0 shadow-sm h-100">
              <Card.Body className="p-4">
                <h5 className="h6 fw-bold mb-4 d-flex align-items-center gap-2" style={{ fontFamily: 'var(--font-heading)' }}>
                  <FiSliders className="text-primary" /> {t('settings.appTab')}
                </h5>

                <div className="mb-4 pb-3 border-bottom">
                  <span className="small text-secondary fw-semibold d-block mb-3">
                    {t('settings.theme')}
                  </span>
                  <div className="d-flex gap-3 flex-wrap">
                    <Button
                      variant={theme === 'light' ? 'primary' : 'outline-secondary'}
                      onClick={() => handleThemeChange('light')}
                      className="d-flex align-items-center gap-2 px-4 py-2"
                    >
                      <FiSun /> {t('settings.lightMode')}
                    </Button>
                    <Button
                      variant={theme === 'dark' ? 'primary' : 'outline-secondary'}
                      onClick={() => handleThemeChange('dark')}
                      className="d-flex align-items-center gap-2 px-4 py-2"
                    >
                      <FiMoon /> {t('settings.darkMode')}
                    </Button>
                  </div>
                </div>

                <div>
                  <span className="small text-secondary fw-semibold d-block mb-3">
                    {t('settings.lang')}
                  </span>
                  <Form.Select
                    value={language}
                    onChange={(e) => handleLanguageChange(e.target.value)}
                    style={{ maxWidth: '320px' }}
                  >
                    {supported.map((code) => (
                      <option key={code} value={code}>{LANG_LABELS[code]}</option>
                    ))}
                  </Form.Select>
                </div>
              </Card.Body>
            </Card>
          </Col>

          <Col md={6}>
            <Card className="glass-panel border-0 shadow-sm h-100">
              <Card.Body className="p-4">
                <h5 className="h6 fw-bold mb-4 d-flex align-items-center gap-2" style={{ fontFamily: 'var(--font-heading)' }}>
                  <FiImage className="text-primary" /> {t('avatarUi.title')}
                </h5>
                <div className="small text-secondary mb-3">
                  {t('avatarUi.subtitle')}
                </div>
                <AvatarCropper
                  initialSrc={user?.avatar || ''}
                  onApply={handleAvatarApply}
                />
                {savingAvatar && <div className="small text-primary mt-2">{t('avatarUi.saving')}</div>}
              </Card.Body>
            </Card>
          </Col>
        </Row>

        {isAdminUser && (
          <Row className="g-4 mt-1">
            <Col md={12}>
              <Card className="glass-panel border-0 shadow-sm">
                <Card.Body className="p-4">
                  <h5 className="h6 fw-bold mb-3 d-flex align-items-center gap-2" style={{ fontFamily: 'var(--font-heading)' }}>
                    <FiZap className="text-primary" /> Banner quảng cáo
                  </h5>
                  <p className="small text-secondary mb-3">
                    Banner chạy phía trên phần chào mừng ở Bảng điều khiển. Chỉ quản trị viên mới có thể chỉnh sửa.
                  </p>
                  <div className="d-flex align-items-center gap-3 flex-wrap">
                    <Form.Check
                      type="switch"
                      id="banner-toggle"
                      label={bannerCfg.enabled ? 'Đang bật' : 'Đang tắt'}
                      checked={bannerCfg.enabled}
                      onChange={(e) => toggleBannerEnabled(e.target.checked)}
                    />
                    <Button variant="primary" onClick={() => setShowBannerEdit(true)} className="d-flex align-items-center gap-2">
                      <FiEdit2 /> Chỉnh sửa banner
                    </Button>
                  </div>
                  <div className="small text-secondary mt-2">
                    Nội dung hiện tại: <span className="text-body">"{bannerCfg.text}"</span>
                  </div>
                </Card.Body>
              </Card>
            </Col>
          </Row>
        )}

        <BannerEditModal
          show={showBannerEdit}
          onClose={() => setShowBannerEdit(false)}
          onSaved={(c) => setBannerCfg(c)}
        />
      </Container>
    </AppLayout>
  );
};

export default SettingsPage;
