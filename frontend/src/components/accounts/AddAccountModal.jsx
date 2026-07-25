import React, { useState, useEffect, useMemo } from 'react';
import { Modal, Button, Form, Alert, InputGroup } from 'react-bootstrap';
import { FiAlertCircle, FiEye, FiEyeOff } from 'react-icons/fi';
import { useLanguage } from '../../context/LanguageContext';
import { translateFieldLabel } from '../../utils/fieldLabel';
import useDuplicateCheck from '../../hooks/useDuplicateCheck';

// pick the field used as identifier: prefer email, else username-ish
const pickIdentifierField = (fields) => {
  if (!fields) return null;
  return fields.find(f => f.fieldType === 'email')
      || fields.find(f => /email|username|user|login|account|mail/i.test(f.fieldKey));
};

const AddAccountModal = ({ show, onHide, service, onSubmit }) => {
  const { t } = useLanguage();
  const [label, setLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [fieldsData, setFieldsData] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState('');
  // Toggle hiển thị nội dung cho từng field kiểu password (theo fieldKey)
  const [visibleFields, setVisibleFields] = useState({});
  const toggleVisible = (key) => setVisibleFields((p) => ({ ...p, [key]: !p[key] }));

  useEffect(() => {
    if (service?.fields) {
      const initial = {};
      service.fields.forEach((f) => {
        if (f.isEnabled && f.fieldKey !== 'notes' && !['email_otp','email_all'].includes(f.fieldKey)) {
          initial[f.fieldKey] = '';
        }
      });
      setFieldsData(initial);
      setLabel(''); setNotes(''); setSubmitErr('');
    }
  }, [service, show]);

  const identifierField = useMemo(() => pickIdentifierField(service?.fields), [service]);
  const identifierValue = identifierField ? fieldsData[identifierField.fieldKey] : '';
  const { checking, duplicate } = useDuplicateCheck(service?._id, identifierValue);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!label || duplicate) return;
    const formattedData = Object.keys(fieldsData).filter(k => String(fieldsData[k] ?? '').trim() !== '').map((key) => ({ fieldKey: key, value: fieldsData[key] }));
    setSubmitting(true); setSubmitErr('');
    try {
      await onSubmit({ serviceId: service._id, label, data: formattedData, notes });
    } catch (err) {
      setSubmitErr(err?.response?.data?.message || 'Không thể lưu tài khoản.');
    } finally { setSubmitting(false); }
  };

  const enabled = service?.fields?.filter((f) => f.isEnabled && f.fieldKey !== 'notes' && !['email_otp','email_all'].includes(f.fieldKey)) || [];

  return (
    <Modal show={show} onHide={onHide} centered contentClassName="border-0">
      <div className="custom-card p-4">
        <Modal.Header closeButton className="border-0 pb-0">
          <Modal.Title className="h5 fw-bold text-gradient" style={{ fontFamily: 'var(--font-heading)' }}>
            {t('accounts.addTitle')} {service?.name}
          </Modal.Title>
        </Modal.Header>

        <Form onSubmit={handleSubmit}>
          <Modal.Body className="py-3">
            <Form.Group className="mb-3">
              <Form.Label className="small fw-semibold text-secondary">{t('accounts.label')}</Form.Label>
              <Form.Control type="text" required placeholder={t('accounts.labelPlaceholder')}
                value={label} onChange={(e) => setLabel(e.target.value)}/>
            </Form.Group>

            {enabled.map((field) => {
              const isIdentifier = identifierField && field.fieldKey === identifierField.fieldKey;
              const showDup = isIdentifier && duplicate && !!identifierValue;
              const isPassword = field.fieldType === 'password';
              const isRequired = !!field.required;
              const shown = !!visibleFields[field.fieldKey];
              return (
                <Form.Group className="mb-3" key={field.fieldKey}>
                  <Form.Label className="small fw-semibold text-secondary d-flex justify-content-between">
                    <span>
                      {translateFieldLabel(field, t)}
                      {isRequired && <span className="text-danger ms-1" aria-hidden="true">*</span>}
                    </span>
                    {isIdentifier && checking && <span className="text-muted small">Đang kiểm tra…</span>}
                  </Form.Label>
                  {field.fieldType === 'textarea' ? (
                    <Form.Control as="textarea" rows={2}
                      required={isRequired}
                      value={fieldsData[field.fieldKey] || ''}
                      onChange={(e) => setFieldsData(p => ({...p, [field.fieldKey]: e.target.value}))}/>
                  ) : isPassword ? (
                    <InputGroup>
                      <Form.Control
                        type={shown ? 'text' : 'password'}
                        required={isRequired}
                        isInvalid={showDup}
                        value={fieldsData[field.fieldKey] || ''}
                        onChange={(e) => setFieldsData(p => ({...p, [field.fieldKey]: e.target.value}))}
                        placeholder={t('accounts.fieldPlaceholder', { label: translateFieldLabel(field, t).toLowerCase() })}
                      />
                      <Button
                        variant="outline-secondary"
                        type="button"
                        tabIndex={-1}
                        onClick={() => toggleVisible(field.fieldKey)}
                        title={shown ? 'Ẩn' : 'Hiện'}
                      >
                        {shown ? <FiEyeOff /> : <FiEye />}
                      </Button>
                    </InputGroup>
                  ) : (
                    <Form.Control type={field.fieldType}
                      required={isRequired}
                      isInvalid={showDup}
                      value={fieldsData[field.fieldKey] || ''}
                      onChange={(e) => setFieldsData(p => ({...p, [field.fieldKey]: e.target.value}))}
                      placeholder={t('accounts.fieldPlaceholder', { label: translateFieldLabel(field, t).toLowerCase() })}/>
                  )}
                  {showDup && (
                    <div className="text-danger small mt-1 d-flex align-items-center gap-1">
                      <FiAlertCircle/> Đã có tài khoản trùng {field.fieldType === 'email' ? 'email' : 'định danh'} này trong dịch vụ.
                    </div>
                  )}
                </Form.Group>
              );
            })}

            {service?.fields?.find((f) => f.fieldKey === 'notes')?.isEnabled && (
              <Form.Group className="mb-3">
                <Form.Label className="small fw-semibold text-secondary">{t('accounts.notes')}</Form.Label>
                <Form.Control as="textarea" rows={2} placeholder={t('accounts.notesPlaceholder')}
                  value={notes} onChange={(e) => setNotes(e.target.value)}/>
              </Form.Group>
            )}

            {submitErr && <Alert variant="danger" className="py-2 small mb-0">{submitErr}</Alert>}
          </Modal.Body>

          <Modal.Footer className="border-0 pt-0">
            <Button variant="outline-secondary" onClick={onHide}>{t('common.cancel')}</Button>
            <Button variant="primary" type="submit" disabled={submitting || duplicate}>
              {submitting ? t('common.saving') : t('common.save')}
            </Button>
          </Modal.Footer>
        </Form>
      </div>
    </Modal>
  );
};

export default AddAccountModal;
