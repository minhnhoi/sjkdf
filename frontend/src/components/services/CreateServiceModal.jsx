import React, { useState, useMemo, useEffect } from 'react';
import { Modal, Button, Form, Row, Col, InputGroup, OverlayTrigger, Tooltip } from 'react-bootstrap';
import * as FiIcons from 'react-icons/fi';
import {
  FiPlus, FiTrash2, FiType, FiLock, FiMail, FiFileText,
  FiHash, FiLink, FiCalendar, FiKey, FiPhone, FiGlobe, FiRefreshCw, FiShield, FiMenu,
} from 'react-icons/fi';
import { useLanguage } from '../../context/LanguageContext';
import { isImageIcon } from '../../utils/serviceIcon';
import { uploadToCloudinary } from '../../api/cloudinary';

const FIELD_TYPES = [
  { value: 'text', label: 'Text', icon: FiType },
  { value: 'password', label: 'Password', icon: FiLock },
  { value: 'email', label: 'Email', icon: FiMail },
  { value: 'textarea', label: 'Textarea', icon: FiFileText },
  { value: 'number', label: 'Number', icon: FiHash },
  { value: 'url', label: 'URL', icon: FiLink },
  { value: 'date', label: 'Date', icon: FiCalendar },
  { value: 'api_key', label: 'API Key', icon: FiKey },
  { value: 'phone', label: 'Phone', icon: FiPhone },
];

const ICONS_LIST = [
  'FiGlobe','FiMail','FiLock','FiDatabase','FiServer','FiShield','FiCpu','FiKey',
  'FiUsers','FiCommand','FiCloud','FiCreditCard','FiSmartphone','FiMonitor',
  'FiYoutube','FiFacebook','FiInstagram','FiTwitter','FiGithub','FiFigma',
];

const COLOR_PRESETS = ['#6C63FF','#00D9FF','#FF6B6B','#00C48C','#FFB800','#F472B6','#8B5CF6','#F97316'];

// Chuẩn hoá về "#rrggbb" thường (viết thường), dùng cho so khớp trùng màu.
const normalizeHex = (v) => {
  const s = String(v || '').trim().toLowerCase();
  if (/^#([0-9a-f]{3})$/.test(s)) return '#' + s.slice(1).split('').map(c => c + c).join('');
  return s;
};

// Sinh 1 màu HSL ngẫu nhiên, đảm bảo đủ sáng/bão hoà để nhìn đẹp trên card.
const randomVibrantHex = () => {
  const h = Math.floor(Math.random() * 360);
  const s = 55 + Math.floor(Math.random() * 25);      // 55-80%
  const l = 48 + Math.floor(Math.random() * 12);      // 48-60%
  // HSL -> RGB
  const c = (1 - Math.abs(2 * l / 100 - 1)) * (s / 100);
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l / 100 - c / 2;
  let [r, g, b] = h < 60  ? [c, x, 0]
                : h < 120 ? [x, c, 0]
                : h < 180 ? [0, c, x]
                : h < 240 ? [0, x, c]
                : h < 300 ? [x, 0, c]
                :           [c, 0, x];
  const toHex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return '#' + toHex(r) + toHex(g) + toHex(b);
};

// Khoảng cách RGB giữa 2 hex — dùng để chọn màu "đủ khác" các màu đã tạo.
const rgbDistance = (a, b) => {
  const parse = (h) => {
    const s = normalizeHex(h).replace('#', '');
    return [parseInt(s.slice(0,2),16), parseInt(s.slice(2,4),16), parseInt(s.slice(4,6),16)];
  };
  try {
    const [r1,g1,b1] = parse(a);
    const [r2,g2,b2] = parse(b);
    return Math.sqrt((r1-r2)**2 + (g1-g2)**2 + (b1-b2)**2);
  } catch { return Infinity; }
};

// Chọn 1 màu ngẫu nhiên trong toàn bộ dải màu (HSL 360°), khác các màu đã dùng
// và đủ khác biệt về khoảng cách RGB để không bị "gần giống" màu cũ.
const pickRandomDistinctColor = (existing = []) => {
  const used = new Set(existing.map(normalizeHex).filter(Boolean));
  let best = null;
  let bestDist = -1;
  // Thử tối đa 80 lần: chọn màu có khoảng cách tối thiểu tới các màu đã dùng là lớn nhất.
  for (let i = 0; i < 80; i++) {
    const c = randomVibrantHex();
    if (used.has(normalizeHex(c))) continue;
    const minDist = existing.length
      ? Math.min(...existing.map(e => rgbDistance(c, e)))
      : Infinity;
    if (minDist > 60) return c;      // đủ khác → nhận ngay
    if (minDist > bestDist) { best = c; bestDist = minDist; }
  }
  return best || randomVibrantHex();
};

const CreateServiceModal = ({ show, onHide, onSubmit, initialService = null, existingColors = [] }) => {
  const { t } = useLanguage();
  const isEditMode = !!initialService;

  const DEFAULT_PRESETS = useMemo(() => ([
    { key: 'username',  label: t('services.presets.username'), type: 'text',     enabled: true,  required: true,  placeholder: t('services.presets.usernamePh') },
    { key: 'password',  label: t('services.presets.password'), type: 'password', enabled: true,  required: true,  placeholder: '••••••••' },
    { key: 'notes',     label: t('services.presets.notes'),    type: 'textarea', enabled: true,  required: false, placeholder: t('services.presets.notesPh') },
    { key: 'recovery',  label: t('services.presets.recovery'), type: 'textarea', enabled: false, required: false, placeholder: t('services.presets.recoveryPh') },
    { key: 'twofa',     label: t('services.presets.twofa'),    type: 'api_key',  enabled: false, required: false, placeholder: t('services.presets.twofaPh') },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ]), [t]);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('FiGlobe');
  const [color, setColor] = useState('#6C63FF');
  const [fields, setFields] = useState(DEFAULT_PRESETS.map((p) => ({ ...p, custom: false })));
  const [otpEnabled, setOtpEnabled] = useState(true);
  const [mailEnabled, setMailEnabled] = useState(true);
  // 2FA (TOTP) — mặc định tắt để tương thích ngược. Khi bật: các account của
  // dịch vụ này sẽ có nút "Get 2FA" và mục cấu hình secret trong modal IMAP.
  const [twofaEnabled, setTwofaEnabled] = useState(false);
  // Khóa danh mục: khi bật, user thường sẽ không thấy/không truy cập được
  // service này. Admin luôn thấy và thao tác bình thường.
  const [isLocked, setIsLocked] = useState(false);
  // PUBLIC: khi bật, mọi user đã đăng nhập đều xem được toàn bộ thông tin
  // trong danh mục. Muốn có quyền quản trị (thêm/sửa/xoá tài khoản), user
  // phải bấm "Mở khoá quyền quản trị" trong trang chi tiết và được admin duyệt.
  const [isPublic, setIsPublic] = useState(false);

  const iconIsImage = isImageIcon(icon);
  const IconPreview = iconIsImage ? null : (FiIcons[icon] || FiGlobe);
  const fileInputRef = React.useRef(null);
  const [iconTab, setIconTab] = React.useState(iconIsImage ? 'image' : 'icon');
  const [iconUrl, setIconUrl] = React.useState(iconIsImage ? icon : '');
  const [uploadError, setUploadError] = React.useState('');

  // Prefill state từ service khi mở modal ở chế độ Sửa. Reset khi đóng để
  // lần mở tiếp theo không dính state cũ. Chạy mỗi khi mở lại modal.
  useEffect(() => {
    if (!show) return;
    if (initialService) {
      setName(initialService.name || '');
      setDescription(initialService.description || '');
      setIcon(initialService.icon || 'FiGlobe');
      setColor(initialService.color || '#6C63FF');
      const fromSvc = (initialService.fields || [])
        .slice()
        .sort((a, b) => (a.order || 0) - (b.order || 0))
        .map(f => ({
          key: f.fieldKey,
          label: f.fieldLabel,
          type: f.fieldType || 'text',
          enabled: f.isEnabled !== false,
          required: !!f.required,
          placeholder: f.placeholder || '',
          // Field custom = không nằm trong bộ preset mặc định của dịch vụ.
          custom: !DEFAULT_PRESETS.some(p => p.key === f.fieldKey),
        }));
      setFields(fromSvc.length ? fromSvc : DEFAULT_PRESETS.map((p) => ({ ...p, custom: false })));
      setOtpEnabled(initialService.settings?.otpEnabled !== false);
      setMailEnabled(initialService.settings?.mailEnabled !== false);
      setTwofaEnabled(initialService.settings?.twofaEnabled === true);
      setIsLocked(!!initialService.isLocked);
      setIsPublic(!!initialService.isPublic);
      const imgIcon = isImageIcon(initialService.icon || '');
      setIconTab(imgIcon ? (String(initialService.icon).startsWith('data:') ? 'upload' : 'url') : 'icon');
      setIconUrl(imgIcon ? initialService.icon : '');
    } else {
      setName(''); setDescription(''); setIcon('FiGlobe');
      setColor(pickRandomDistinctColor(existingColors || []));
      setFields(DEFAULT_PRESETS.map((p) => ({ ...p, custom: false })));
      setOtpEnabled(true); setMailEnabled(true);
      setTwofaEnabled(false);
      setIsLocked(false);
      setIsPublic(false);
      setIconTab('icon'); setIconUrl('');
    }
    setUploadError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, initialService?._id]);

  const handleFileChoose = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError(t('services.iconUploadInvalid'));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setUploadError(t('services.iconUploadTooBig'));
      return;
    }
    setUploadError('');
    try {
      const att = await uploadToCloudinary(file, { folder: 'service-icon' });
      const url = att.url || att.secure_url || '';
      setIcon(url);
      setIconUrl(url);
    } catch (err) {
      setUploadError(err?.response?.data?.message || err.message || 'Upload Cloudinary thất bại');
    }
  };

  const updateField = (idx, patch) => setFields((prev) => prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  const removeField = (idx) => setFields((prev) => prev.filter((_, i) => i !== idx));
  const addCustomField = () => {
    const uid = `custom_${Date.now().toString(36)}`;
    setFields((prev) => [
      ...prev,
      { key: uid, label: t('services.presets.custom'), type: 'text', enabled: true, required: false, placeholder: '', custom: true },
    ]);
  };

  // Drag & drop reorder for the field rows. Uses native HTML5 drag events so
  // no extra dependency is required. `dragIndex` is the row currently being
  // dragged; `dragOverIndex` is the row currently being hovered while dragging.
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const moveField = (from, to) => {
    if (from === to || from == null || to == null) return;
    setFields((prev) => {
      const next = prev.slice();
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const enabledCount = useMemo(() => fields.filter((f) => f.enabled).length, [fields]);
  const requiredCount = useMemo(() => fields.filter((f) => f.required && f.enabled).length, [fields]);

  // Chọn màu ngẫu nhiên khác các màu dịch vụ đã tạo (và khác màu đang chọn).
  const handleRandomColor = () => {
    const avoid = existingColors.filter(c => normalizeHex(c) !== normalizeHex(color));
    setColor(pickRandomDistinctColor(avoid));
  };

  const reset = () => {
    setName(''); setDescription(''); setIcon('FiGlobe'); setColor('#6C63FF');
    setFields(DEFAULT_PRESETS.map((p) => ({ ...p, custom: false })));
    setOtpEnabled(true); setMailEnabled(true); setTwofaEnabled(false); setIsLocked(false); setIsPublic(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name) return;
    try {
      const result = await onSubmit({
        name,
        description,
        icon,
        color,
        fields: fields.map((f, index) => ({
          fieldKey: f.key,
          fieldLabel: f.label,
          fieldType: f.type,
          isEnabled: f.enabled,
          required: !!f.required,
          placeholder: f.placeholder || '',
          order: index,
        })),
        settings: { otpEnabled, mailEnabled, twofaEnabled },
        isLocked,
        isPublic,
      });
      // Chỉ reset ở chế độ Create — Edit thì giữ nguyên state để parent
      // đóng modal chủ động sau khi PUT thành công.
      if (result !== false && !isEditMode) reset();
    } catch (_err) {
      // Keep form open so user can adjust (e.g. duplicate name)
    }
  };

  return (
    <Modal show={show} onHide={onHide} centered size="lg" contentClassName="border-0">
      <div className="custom-card p-0" style={{ overflow: 'hidden' }}>
        <div
          className="p-4 d-flex align-items-center gap-3"
          style={{
            background: `linear-gradient(135deg, ${color}22, transparent)`,
            borderBottom: '1px solid var(--border-color)',
          }}
        >
          <div
            className="d-flex align-items-center justify-content-center rounded overflow-hidden"
            style={{ width: 56, height: 56, background: iconIsImage ? '#fff' : color, color: '#fff', fontSize: 24, border: iconIsImage ? '1px solid var(--border-color)' : 'none' }}
          >
            {iconIsImage ? (
              <img src={icon} alt="logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <IconPreview />
            )}
          </div>
          <div className="flex-grow-1 min-w-0">
            <div className="fw-bold text-truncate" style={{ fontFamily: 'var(--font-heading)' }}>
              {name || t('services.previewNewName')}
            </div>
            <div className="text-secondary small text-truncate">
              {description || t('services.previewNewDesc')}
            </div>
            <div className="d-flex gap-2 mt-1 small text-muted">
              <span>{t('services.previewFields', { count: enabledCount })}</span>
              <span>•</span>
              <span>{t('services.previewRequired', { count: requiredCount })}</span>
            </div>
          </div>
          <Button variant="link" className="text-secondary p-0" onClick={onHide} style={{ fontSize: 24 }}>×</Button>
        </div>

        <Form onSubmit={handleSubmit}>
          <Modal.Body className="p-4">
            {/* Basic info */}
            <div className="mb-4">
              <div className="small fw-bold text-secondary text-uppercase mb-3" style={{ letterSpacing: 0.5 }}>
                {t('services.basicInfo')}
              </div>
              <Row className="g-3">
                <Col md={7}>
                  <Form.Label className="small fw-semibold text-secondary mb-1">{t('services.name')} *</Form.Label>
                  <Form.Control
                    type="text" required placeholder={t('services.namePlaceholder')}
                    value={name} onChange={(e) => setName(e.target.value)}
                  />
                </Col>
                <Col md={5}>
                  <Form.Label className="small fw-semibold text-secondary mb-1">{t('services.color')}</Form.Label>
                  <InputGroup>
                    <Form.Control type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ maxWidth: 56, padding: 4 }} />
                    <Form.Control type="text" value={color} onChange={(e) => setColor(e.target.value)} placeholder="#HEX" />
                    <OverlayTrigger placement="top" overlay={<Tooltip>Chọn ngẫu nhiên (khác các màu đã tạo)</Tooltip>}>
                      <Button
                        type="button"
                        variant="outline-secondary"
                        onClick={handleRandomColor}
                        aria-label="Ngẫu nhiên"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <FiRefreshCw />
                      </Button>
                    </OverlayTrigger>
                  </InputGroup>
                  <div className="d-flex gap-2 mt-2 flex-wrap align-items-center">
                    {COLOR_PRESETS.map((c) => {
                      const used = existingColors.some(e => normalizeHex(e) === normalizeHex(c));
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setColor(c)}
                          aria-label={c}
                          title={used ? `${c} · đã dùng ở dịch vụ khác` : c}
                          style={{
                            width: 24, height: 24, borderRadius: 6, background: c,
                            border: normalizeHex(color) === normalizeHex(c) ? '2px solid var(--text-primary)' : '1px solid var(--border-color)',
                            cursor: 'pointer',
                            position: 'relative',
                            opacity: used ? 0.45 : 1,
                          }}
                        />
                      );
                    })}
                  </div>
                </Col>
                <Col md={12}>
                  <Form.Label className="small fw-semibold text-secondary mb-1">{t('services.description')}</Form.Label>
                  <Form.Control
                    as="textarea" rows={2}
                    placeholder={t('services.descriptionPlaceholder')}
                    value={description} onChange={(e) => setDescription(e.target.value)}
                  />
                </Col>
              </Row>
            </div>

            {/* Logo / Icon */}
            <div className="mb-4">
              <div className="small fw-bold text-secondary text-uppercase mb-3" style={{ letterSpacing: 0.5 }}>
                {t('services.icon')}
              </div>

              <div className="d-flex gap-2 mb-3 flex-wrap">
                {[
                  { id: 'icon', label: t('services.iconTabIcon') },
                  { id: 'url', label: t('services.iconTabUrl') },
                  { id: 'upload', label: t('services.iconTabUpload') },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setIconTab(tab.id)}
                    style={{
                      padding: '6px 14px', borderRadius: 999, fontSize: 12, fontWeight: 600,
                      background: iconTab === tab.id ? `${color}22` : 'var(--surface-elevated)',
                      color: iconTab === tab.id ? color : 'var(--text-secondary)',
                      border: `1px solid ${iconTab === tab.id ? color : 'var(--border-color)'}`,
                      cursor: 'pointer',
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {iconTab === 'icon' && (
                <div className="d-flex gap-2 flex-wrap">
                  {ICONS_LIST.map((ic) => {
                    const I = FiIcons[ic];
                    const active = icon === ic;
                    return (
                      <button
                        key={ic}
                        type="button"
                        onClick={() => setIcon(ic)}
                        style={{
                          width: 44, height: 44, borderRadius: 10,
                          display: 'grid', placeItems: 'center',
                          background: active ? `${color}22` : 'var(--surface-elevated)',
                          color: active ? color : 'var(--text-secondary)',
                          border: `1px solid ${active ? color : 'var(--border-color)'}`,
                          cursor: 'pointer',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        {I ? <I /> : null}
                      </button>
                    );
                  })}
                </div>
              )}

              {iconTab === 'url' && (
                <div>
                  <Form.Control
                    type="url"
                    placeholder="https://example.com/logo.png"
                    value={iconUrl}
                    onChange={(e) => { setIconUrl(e.target.value); setIcon(e.target.value); }}
                  />
                  <div className="small text-muted mt-1">{t('services.iconUrlHint')}</div>
                </div>
              )}

              {iconTab === 'upload' && (
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleFileChoose}
                  />
                  <div className="d-flex gap-2 align-items-center flex-wrap">
                    <Button size="sm" variant="outline-primary" type="button" onClick={() => fileInputRef.current?.click()}>
                      {t('services.iconUploadBtn')}
                    </Button>
                    {iconIsImage && icon.startsWith('data:') && (
                      <Button size="sm" variant="outline-secondary" type="button" onClick={() => { setIcon('FiGlobe'); setIconTab('icon'); }}>
                        {t('common.remove') || 'Xoá'}
                      </Button>
                    )}
                    <span className="small text-muted">{t('services.iconUploadHint')}</span>
                  </div>
                  {uploadError && <div className="small text-danger mt-2">{uploadError}</div>}
                </div>
              )}
            </div>

            {/* OTP & Mail features */}
            <div className="mb-4">
              <div className="small fw-bold text-secondary text-uppercase mb-3" style={{ letterSpacing: 0.5 }}>
                {t('services.sectionOtp')}
              </div>
              <div className="d-flex flex-column gap-2">
                <div
                  className="d-flex align-items-center justify-content-between gap-2 p-2 rounded"
                  style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border-color)' }}
                >
                  <div className="d-flex align-items-center gap-2">
                    <FiKey />
                    <div>
                      <div className="small fw-semibold">{t('services.otpEnabled')}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{t('services.otpEnabledHint')}</div>
                    </div>
                  </div>
                  <Form.Check
                    type="switch"
                    id="create-otp-enabled"
                    checked={otpEnabled}
                    onChange={(e) => setOtpEnabled(e.target.checked)}
                  />
                </div>
                <div
                  className="d-flex align-items-center justify-content-between gap-2 p-2 rounded"
                  style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border-color)' }}
                >
                  <div className="d-flex align-items-center gap-2">
                    <FiMail />
                    <div>
                      <div className="small fw-semibold">{t('services.mailEnabled')}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{t('services.mailEnabledHint')}</div>
                    </div>
                  </div>
                  <Form.Check
                    type="switch"
                    id="create-mail-enabled"
                    checked={mailEnabled}
                    onChange={(e) => setMailEnabled(e.target.checked)}
                  />
                </div>
                <div
                  className="d-flex align-items-center justify-content-between gap-2 p-2 rounded"
                  style={{ background: 'var(--surface-elevated)', border: '1px solid var(--border-color)' }}
                >
                  <div className="d-flex align-items-center gap-2">
                    <FiShield />
                    <div>
                      <div className="small fw-semibold">{t('services.twofaEnabled')}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>
                        {t('services.twofaEnabledHint')}
                      </div>
                    </div>
                  </div>
                  <Form.Check
                    type="switch"
                    id="create-twofa-enabled"
                    checked={twofaEnabled}
                    onChange={(e) => setTwofaEnabled(e.target.checked)}
                  />
                </div>
                <div
                  className="d-flex align-items-center justify-content-between gap-2 p-2 rounded"
                  style={{
                    background: isLocked ? 'rgba(239, 68, 68, 0.08)' : 'var(--surface-elevated)',
                    border: `1px solid ${isLocked ? 'rgba(239, 68, 68, 0.5)' : 'var(--border-color)'}`,
                  }}
                >
                  <div className="d-flex align-items-center gap-2">
                    <FiLock color={isLocked ? '#ef4444' : undefined} />
                    <div>
                      <div className="small fw-semibold">Khóa danh mục dịch vụ</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>
                        Khi bật: chỉ admin thấy & truy cập; user thường bị chặn hoàn toàn (cả URL trực tiếp).
                      </div>
                    </div>
                  </div>
                  <Form.Check
                    type="switch"
                    id="create-service-locked"
                    checked={isLocked}
                    onChange={(e) => setIsLocked(e.target.checked)}
                  />
                </div>
                <div
                  className="d-flex align-items-center justify-content-between gap-2 p-2 rounded"
                  style={{
                    background: isPublic ? 'rgba(34, 197, 94, 0.10)' : 'var(--surface-elevated)',
                    border: `1px solid ${isPublic ? 'rgba(34, 197, 94, 0.55)' : 'var(--border-color)'}`,
                  }}
                >
                  <div className="d-flex align-items-center gap-2">
                    <FiGlobe color={isPublic ? '#16a34a' : undefined} />
                    <div>
                      <div className="small fw-semibold">Public — Mọi người xem được</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>
                        Khi bật: mọi user đã đăng nhập đều xem đầy đủ thông tin. Muốn thêm/sửa/xoá tài khoản
                        phải bấm "Mở khoá quyền quản trị" và được admin duyệt — quyền chỉ áp cho dịch vụ này,
                        không thể truy cập API khác.
                      </div>
                    </div>
                  </div>
                  <Form.Check
                    type="switch"
                    id="create-service-public"
                    checked={isPublic}
                    disabled={isLocked}
                    onChange={(e) => setIsPublic(e.target.checked)}
                  />
                </div>
              </div>
            </div>

            {/* Fields */}
            <div>
              <div className="d-flex align-items-center justify-content-between mb-3">
                <div className="small fw-bold text-secondary text-uppercase" style={{ letterSpacing: 0.5 }}>
                  {t('services.fieldsConfig')}
                  <span className="ms-2 badge bg-primary-subtle text-primary">
                    {t('services.fieldsEnabled', { count: enabledCount, total: fields.length })}
                  </span>
                </div>
                <Button size="sm" variant="outline-primary" type="button" onClick={addCustomField} className="d-flex align-items-center gap-1">
                  <FiPlus /> {t('services.addField')}
                </Button>
              </div>

              <div className="d-flex flex-column gap-2">
                {fields.map((f, idx) => {
                  const TypeIcon = (FIELD_TYPES.find((tt) => tt.value === f.type) || FIELD_TYPES[0]).icon;
                  const isDragging = dragIndex === idx;
                  const isOver = dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;
                  return (
                    <div
                      key={f.key}
                      className="d-flex align-items-center gap-2 p-2 rounded"
                      onDragOver={(e) => {
                        if (dragIndex === null) return;
                        e.preventDefault();
                        if (dragOverIndex !== idx) setDragOverIndex(idx);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragIndex !== null) moveField(dragIndex, idx);
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      style={{
                        background: 'var(--surface-elevated)',
                        border: `1px solid ${isOver ? 'var(--primary-color, #6C63FF)' : 'var(--border-color)'}`,
                        opacity: isDragging ? 0.4 : (f.enabled ? 1 : 0.6),
                        transform: isOver ? 'translateY(-1px)' : 'none',
                        transition: 'transform 0.12s ease, border-color 0.12s ease, opacity 0.12s ease',
                        boxShadow: isOver ? '0 4px 12px rgba(108,99,255,0.15)' : 'none',
                      }}
                    >
                      <span
                        draggable
                        onDragStart={(e) => {
                          setDragIndex(idx);
                          try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(idx)); } catch (_) {}
                        }}
                        onDragEnd={() => { setDragIndex(null); setDragOverIndex(null); }}
                        title={t('services.dragToReorder')}
                        aria-label={t('services.dragToReorder')}
                        style={{
                          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                          width: 24, height: 30, borderRadius: 6, cursor: 'grab',
                          color: 'var(--text-muted)', userSelect: 'none',
                        }}
                      >
                        <FiMenu />
                      </span>
                      <Form.Check
                        type="switch"
                        id={`sw-${f.key}`}
                        checked={f.enabled}
                        onChange={(e) => updateField(idx, { enabled: e.target.checked })}
                      />
                      <div className="text-secondary d-flex align-items-center justify-content-center" style={{ width: 32 }}>
                        <TypeIcon />
                      </div>
                      <Form.Control
                        size="sm" type="text" value={f.label}
                        onChange={(e) => updateField(idx, { label: e.target.value })}
                        placeholder={t('services.fieldLabelPlaceholder')}
                        style={{ maxWidth: 220 }}
                      />
                      <Form.Select
                        size="sm" value={f.type}
                        onChange={(e) => updateField(idx, { type: e.target.value })}
                        style={{ maxWidth: 130 }}
                      >
                        {FIELD_TYPES.map((tt) => (
                          <option key={tt.value} value={tt.value}>{tt.label}</option>
                        ))}
                      </Form.Select>
                      <Form.Control
                        size="sm" type="text"
                        value={f.placeholder || ''}
                        onChange={(e) => updateField(idx, { placeholder: e.target.value })}
                        placeholder={t('services.fieldPlaceholderHint')}
                        className="flex-grow-1"
                      />
                      <button
                        type="button"
                        onClick={() => updateField(idx, { required: !f.required })}
                        title={t('services.fieldRequired')}
                        style={{
                          width: 30, height: 30, borderRadius: 6,
                          background: f.required ? 'var(--danger-color)' : 'var(--surface-color)',
                          color: f.required ? '#fff' : 'var(--text-muted)',
                          border: `1px solid ${f.required ? 'var(--danger-color)' : 'var(--border-color)'}`,
                          cursor: 'pointer', fontWeight: 700,
                        }}
                      >
                        *
                      </button>
                      {f.custom && (
                        <button
                          type="button"
                          onClick={() => removeField(idx)}
                          title={t('services.fieldRemove')}
                          style={{
                            width: 30, height: 30, borderRadius: 6,
                            background: 'transparent', color: 'var(--danger-color)',
                            border: '1px solid var(--border-color)', cursor: 'pointer',
                          }}
                        >
                          <FiTrash2 />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </Modal.Body>

          <Modal.Footer className="border-0 pt-0 px-4 pb-4">
            <Button variant="light" onClick={onHide} className="px-4 py-2 border">
              {t('common.cancel')}
            </Button>
            <Button type="submit" className="btn-gradient-primary border-0 px-4 py-2">
              {isEditMode ? (t('common.update') || 'Cập nhật') : t('common.save')}
            </Button>
          </Modal.Footer>
        </Form>
      </div>
    </Modal>
  );
};

export default CreateServiceModal;
