import React, { useState, useEffect } from 'react';
import { Form, Button, Row, Col, Card, InputGroup } from 'react-bootstrap';
import {
  FiMail, FiKey, FiServer, FiClock, FiZap,
  FiHash, FiAtSign, FiInfo, FiEye, FiEyeOff, FiSave, FiSearch, FiUser, FiShield,
} from 'react-icons/fi';
import { useLanguage } from '../../context/LanguageContext';
import api from '../../api/axios';

/**
 * Section-by-section service configuration:
 *  1. Email / SMTP — outbound mail account
 *  2. OTP & Mail   — how OTPs are fetched and how long they stay valid
 */
const ServiceSettings = ({ service, onUpdateSuccess, onToast }) => {
  const { t } = useLanguage();
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [mailFromName, setMailFromName] = useState('');
  const [showPass, setShowPass] = useState(false);

  // OTP & mail behaviour
  const [otpTtlMinutes, setOtpTtlMinutes] = useState(10);
  const [otpMaxScan, setOtpMaxScan] = useState(15);
  const [otpAutoLatest, setOtpAutoLatest] = useState(true);
  const [otpEnabled, setOtpEnabled] = useState(true);
  const [mailEnabled, setMailEnabled] = useState(true);
  const [twofaEnabled, setTwofaEnabled] = useState(false);
  // Toggles quyết định các trường lọc trong bảng cấu hình IMAP.
  const [otpAllowedSendersEnabled, setOtpAllowedSendersEnabled] = useState(true);
  const [otpConditionalEmailEnabled, setOtpConditionalEmailEnabled] = useState(false);

  const [loading, setLoading] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (service && service.settings) {
      setSmtpHost(service.settings.smtpHost || '');
      setSmtpPort(service.settings.smtpPort || 587);
      setSmtpUser(service.settings.smtpUser || '');
      setSmtpPass(service.settings.smtpPass || '');
      setMailFromName(service.settings.mailFromName || '');
      setOtpTtlMinutes(service.settings.otpTtlMinutes ?? 10);
      setOtpMaxScan(service.settings.otpMaxScan ?? 15);
      setOtpAutoLatest(service.settings.otpAutoLatest !== false);
      setOtpEnabled(service.settings.otpEnabled !== false);
      setMailEnabled(service.settings.mailEnabled !== false);
      setTwofaEnabled(service.settings.twofaEnabled === true);
      setOtpAllowedSendersEnabled(service.settings.otpAllowedSendersEnabled !== false);
      setOtpConditionalEmailEnabled(service.settings.otpConditionalEmailEnabled === true);
    }
  }, [service]);

  const handleTestMail = async () => {
    setTesting(true);
    try {
      const resp = await api.post(`/services/${service._id}/test-mail`, testTo ? { to: testTo } : {});
      if (resp.data?.success) {
        onToast(resp.data.message || 'Đã gửi mail test.', 'success');
      } else {
        onToast(resp.data?.message || 'Gửi mail test thất bại.', 'error');
      }
    } catch (err) {
      onToast(err.response?.data?.message || 'Gửi mail test thất bại.', 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const response = await api.put(`/services/${service._id}/settings`, {
        smtpHost, smtpPort, smtpUser, smtpPass,
        mailFromName,
        otpTtlMinutes, otpMaxScan, otpAutoLatest, otpEnabled, mailEnabled, twofaEnabled,
        otpAllowedSendersEnabled, otpConditionalEmailEnabled,
      });
      if (response.data.success) {
        onToast(response.data.message || t('services.saveSuccess'), 'success');
        if (onUpdateSuccess) onUpdateSuccess();
      }
    } catch (err) {
      onToast(err.response?.data?.message || t('services.saveError'), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Form onSubmit={handleSubmit} className="animate-fade-in svc-settings">
      {/* ---------- SMTP section ---------- */}
      <Card className="svc-section border-0">
        <Card.Body className="p-4 p-lg-5">
          <div className="svc-section__head">
            <div className="svc-section__icon svc-section__icon--indigo">
              <FiMail />
            </div>
            <div className="svc-section__title">
              <h5>{t('services.sectionSmtp')}</h5>
              <p>{t('services.smtpDesc')}</p>
            </div>
          </div>

          <Row className="g-4 mt-2">
            <Col md={8}>
              <Form.Group>
                <Form.Label className="svc-field__label"><FiServer /> {t('services.smtpHost')}</Form.Label>
                <Form.Control
                  type="text"
                  placeholder="smtp.gmail.com"
                  value={smtpHost}
                  onChange={(e) => setSmtpHost(e.target.value)}
                  className="svc-field__input"
                />
                <Form.Text className="svc-field__hint"><FiInfo /> {t('services.smtpHostDesc')}</Form.Text>
              </Form.Group>
            </Col>

            <Col md={4}>
              <Form.Group>
                <Form.Label className="svc-field__label"><FiHash /> {t('services.smtpPort')}</Form.Label>
                <Form.Control
                  type="number"
                  placeholder="587"
                  value={smtpPort}
                  onChange={(e) => setSmtpPort(parseInt(e.target.value) || 0)}
                  className="svc-field__input"
                />
                <Form.Text className="svc-field__hint"><FiInfo /> {t('services.smtpPortDesc')}</Form.Text>
              </Form.Group>
            </Col>

            <Col md={6}>
              <Form.Group>
                <Form.Label className="svc-field__label"><FiAtSign /> {t('services.smtpUser')}</Form.Label>
                <Form.Control
                  type="text"
                  placeholder="your-email@gmail.com"
                  value={smtpUser}
                  onChange={(e) => setSmtpUser(e.target.value)}
                  className="svc-field__input"
                />
                <Form.Text className="svc-field__hint"><FiInfo /> {t('services.smtpUserDesc')}</Form.Text>
              </Form.Group>
            </Col>

            <Col md={6}>
              <Form.Group>
                <Form.Label className="svc-field__label"><FiUser /> {t('services.mailFromName')}</Form.Label>
                <Form.Control
                  type="text"
                  placeholder="Manage Account VIP"
                  value={mailFromName}
                  onChange={(e) => setMailFromName(e.target.value)}
                  className="svc-field__input"
                />
                <Form.Text className="svc-field__hint"><FiInfo /> {t('services.mailFromNameHint')}</Form.Text>
              </Form.Group>
            </Col>

            <Col md={6}>
              <Form.Group>
                <Form.Label className="svc-field__label"><FiKey /> {t('services.smtpPass')}</Form.Label>
                <InputGroup>
                  <Form.Control
                    type={showPass ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    className="svc-field__input"
                  />
                  <Button
                    variant="outline-secondary"
                    type="button"
                    onClick={() => setShowPass(s => !s)}
                    tabIndex={-1}
                  >
                    {showPass ? <FiEyeOff /> : <FiEye />}
                  </Button>
                </InputGroup>
                <Form.Text className="svc-field__hint"><FiInfo /> {t('services.smtpPassDesc')}</Form.Text>
              </Form.Group>
            </Col>
          </Row>

          <div className="mt-4 p-3 rounded" style={{ background: 'rgba(99,102,241,0.06)', border: '1px dashed rgba(99,102,241,0.35)' }}>
            <div className="d-flex align-items-center gap-2 mb-2 fw-semibold" style={{ color: '#6366f1' }}>
              <FiZap /> Gửi mail test
            </div>
            <div className="text-muted small mb-2">
              Lưu cấu hình trước, sau đó gửi thử một mã OTP giả tới email bên dưới để kiểm tra SMTP.
              Bỏ trống để nhận về chính email tài khoản admin đang đăng nhập.
            </div>
            <InputGroup>
              <Form.Control
                type="email"
                placeholder="you@example.com"
                value={testTo}
                onChange={(e) => setTestTo(e.target.value)}
                className="svc-field__input"
              />
              <Button variant="outline-primary" type="button" onClick={handleTestMail} disabled={testing}>
                {testing ? 'Đang gửi…' : 'Gửi thử'}
              </Button>
            </InputGroup>
          </div>
        </Card.Body>
      </Card>

      {/* ---------- OTP & Mail section ---------- */}
      <Card className="svc-section border-0 mt-4">
        <Card.Body className="p-4 p-lg-5">
          <div className="svc-section__head">
            <div className="svc-section__icon svc-section__icon--pink">
              <FiKey />
            </div>
            <div className="svc-section__title">
              <h5>{t('services.sectionOtp')}</h5>
              <p>{t('services.otpIntro')}</p>
            </div>
          </div>

          <Row className="g-4 mt-1">
            <Col md={6}>
              <Form.Group>
                <Form.Label className="svc-field__label"><FiClock /> {t('services.otpTtl')}</Form.Label>
                <InputGroup>
                  <Form.Control
                    type="number" min={1} max={120}
                    value={otpTtlMinutes}
                    onChange={(e) => setOtpTtlMinutes(parseInt(e.target.value) || 0)}
                    className="svc-field__input"
                  />
                  <InputGroup.Text>{t('services.minutes')}</InputGroup.Text>
                </InputGroup>
                <Form.Text className="svc-field__hint"><FiInfo /> {t('services.otpTtlHint')}</Form.Text>
              </Form.Group>
            </Col>

            <Col md={6}>
              <Form.Group>
                <Form.Label className="svc-field__label"><FiSearch /> {t('services.otpMaxScan')}</Form.Label>
                <Form.Control
                  type="number" min={3} max={50}
                  value={otpMaxScan}
                  onChange={(e) => setOtpMaxScan(parseInt(e.target.value) || 0)}
                  className="svc-field__input"
                />
                <Form.Text className="svc-field__hint"><FiInfo /> {t('services.otpMaxScanHint')}</Form.Text>
              </Form.Group>
            </Col>

            <Col xs={12}>
              <div className="svc-toggle">
                <div className="svc-toggle__text">
                  <span className="svc-toggle__label"><FiZap /> {t('services.otpAutoLatest')}</span>
                  <span className="svc-toggle__hint">{t('services.otpAutoLatestHint')}</span>
                </div>
                <Form.Check
                  type="switch"
                  id="otp-auto-latest"
                  checked={otpAutoLatest}
                  onChange={(e) => setOtpAutoLatest(e.target.checked)}
                />
              </div>
            </Col>

            <Col xs={12}>
              <div className="svc-toggle">
                <div className="svc-toggle__text">
                  <span className="svc-toggle__label"><FiKey /> {t('services.otpEnabled')}</span>
                  <span className="svc-toggle__hint">{t('services.otpEnabledHint')}</span>
                </div>
                <Form.Check
                  type="switch"
                  id="otp-enabled"
                  checked={otpEnabled}
                  onChange={(e) => setOtpEnabled(e.target.checked)}
                />
              </div>
            </Col>

            <Col xs={12}>
              <div className="svc-toggle">
                <div className="svc-toggle__text">
                  <span className="svc-toggle__label"><FiMail /> {t('services.mailEnabled')}</span>
                  <span className="svc-toggle__hint">{t('services.mailEnabledHint')}</span>
                </div>
                <Form.Check
                  type="switch"
                  id="mail-enabled"
                  checked={mailEnabled}
                  onChange={(e) => setMailEnabled(e.target.checked)}
                />
              </div>
            </Col>

            <Col xs={12}>
              <div className="svc-toggle">
                <div className="svc-toggle__text">
                  <span className="svc-toggle__label"><FiShield /> {t('services.twofaEnabled')}</span>
                  <span className="svc-toggle__hint">{t('services.twofaEnabledHint')}</span>
                </div>
                <Form.Check
                  type="switch"
                  id="twofa-enabled"
                  checked={twofaEnabled}
                  onChange={(e) => setTwofaEnabled(e.target.checked)}
                />
              </div>
            </Col>

            {/* Toggle: bật/tắt trường "Email gửi OTP được phép" trong cấu hình IMAP */}
            <Col xs={12}>
              <div className="svc-toggle">
                <div className="svc-toggle__text">
                  <span className="svc-toggle__label"><FiAtSign /> {t('services.allowedSendersEnabled')}</span>
                  <span className="svc-toggle__hint">{t('services.allowedSendersEnabledHint')}</span>
                </div>
                <Form.Check
                  type="switch"
                  id="otp-allowed-senders-enabled"
                  checked={otpAllowedSendersEnabled}
                  onChange={(e) => setOtpAllowedSendersEnabled(e.target.checked)}
                />
              </div>
            </Col>

            {/* Toggle: bật/tắt trường "Email điều kiện" (kiểm tra người nhận) */}
            <Col xs={12}>
              <div className="svc-toggle">
                <div className="svc-toggle__text">
                  <span className="svc-toggle__label"><FiMail /> {t('services.conditionalEmailEnabled')}</span>
                  <span className="svc-toggle__hint">{t('services.conditionalEmailEnabledHint')}</span>
                </div>
                <Form.Check
                  type="switch"
                  id="otp-conditional-email-enabled"
                  checked={otpConditionalEmailEnabled}
                  onChange={(e) => setOtpConditionalEmailEnabled(e.target.checked)}
                />
              </div>
            </Col>
          </Row>
        </Card.Body>
      </Card>

      {/* ---------- Save bar ---------- */}
      <div className="svc-savebar">
        <Button
          type="submit"
          disabled={loading}
          className="btn-gradient-primary border-0 d-flex align-items-center gap-2"
        >
          <FiSave />
          {loading ? t('common.saving') : t('settings.saveBtn')}
        </Button>
      </div>
    </Form>
  );
};

export default ServiceSettings;
