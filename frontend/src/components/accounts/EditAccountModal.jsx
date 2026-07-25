import React, { useState, useEffect, useMemo } from 'react';
import { Modal, Button, Form, Alert, InputGroup } from 'react-bootstrap';
import { FiAlertCircle, FiEye, FiEyeOff } from 'react-icons/fi';
import { useLanguage } from '../../context/LanguageContext';
import { translateFieldLabel } from '../../utils/fieldLabel';
import useDuplicateCheck from '../../hooks/useDuplicateCheck';

const pickIdentifierField = (fields) => {
  if (!fields) return null;
  return fields.find(f => f.fieldType === 'email')
      || fields.find(f => /email|username|user|login|account|mail/i.test(f.fieldKey));
};

const EditAccountModal = ({ show, onHide, service, account, onSubmit }) => {
  const { t } = useLanguage();
  const [label, setLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [fieldsData, setFieldsData] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState('');
  const [visibleFields, setVisibleFields] = useState({});
  const toggleVisible = (key) => setVisibleFields((p) => ({ ...p, [key]: !p[key] }));

  useEffect(() => {
    if (account && service) {
      setLabel(account.label || ''); setNotes(account.notes || ''); setSubmitErr('');
      const initialData = {};
      service.fields.forEach(field => {
        if (field.isEnabled && field.fieldKey !== 'notes' && !['email_otp','email_all'].includes(field.fieldKey)) {
          const accField = account.data.find(d => d.fieldKey === field.fieldKey);
          initialData[field.fieldKey] = accField ? accField.value : '';
        }
      });
      setFieldsData(initialData);
    }
  }, [account, service, show]);

  const identifierField = useMemo(() => pickIdentifierField(service?.fields), [service]);
  const identifierValue = identifierField ? fieldsData[identifierField.fieldKey] : '';
  // don't warn on masked values (still encrypted)
  const identifierIsMasked = typeof identifierValue === 'string' && (identifierValue.includes('••') || identifierValue.includes(':'));
  const { checking, duplicate } = useDuplicateCheck(service?._id, identifierIsMasked ? '' : identifierValue, account?._id);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!label || duplicate) return;
    const formattedData = Object.keys(fieldsData).filter(k => String(fieldsData[k] ?? '').trim() !== '').map(key => ({ fieldKey: key, value: fieldsData[key] }));
    setSubmitting(true); setSubmitErr('');
    try {
      await onSubmit(account._id, { label, data: formattedData, notes });
    } catch (err) {
      setSubmitErr(err?.response?.data?.message || 'Không thể cập nhật.');
    } finally { setSubmitting(false); }
  };

  const enabled = service?.fields?.filter(f => f.isEnabled && f.fieldKey !== 'notes' && !['email_otp','email_all'].includes(f.fieldKey)) || [];

  return (
    <Modal show={show} onHide={onHide} centered className="glass-panel" contentClassName="bg-transparent border-0">
      <div className="custom-card p-4">
        <Modal.Header closeButton className="border-0 pb-0">
          <Modal.Title className="h5 fw-bold text-gradient" style={{ fontFamily: 'var(--font-heading)' }}>
            {t('accounts.editTitle')} ({service?.name})
          </Modal.Title>
        </Modal.Header>

        <Form onSubmit={handleSubmit}>
          <Modal.Body className="py-3">
            <Form.Group className="mb-3">
              <Form.Label className="small fw-semibold text-secondary">{t('accounts.label')}</Form.Label>
              <Form.Control type="text" required value={label} onChange={(e) => setLabel(e.target.value)}/>
            </Form.Group>

            {enabled.map((field) => {
              const isIdentifier = identifierField && field.fieldKey === identifierField.fieldKey;
              const showDup = isIdentifier && duplicate && !identifierIsMasked && !!identifierValue;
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
                      onChange={(e) => setFieldsData(p => ({ ...p, [field.fieldKey]: e.target.value }))}/>
                  ) : isPassword ? (
                    <InputGroup>
                      <Form.Control
                        type={shown ? 'text' : 'password'}
                        required={isRequired}
                        isInvalid={showDup}
                        value={fieldsData[field.fieldKey] || ''}
                        onChange={(e) => setFieldsData(p => ({ ...p, [field.fieldKey]: e.target.value }))}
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
                      onChange={(e) => setFieldsData(p => ({ ...p, [field.fieldKey]: e.target.value }))}/>
                  )}
                  {showDup && (
                    <div className="text-danger small mt-1 d-flex align-items-center gap-1">
                      <FiAlertCircle/> Trùng với một tài khoản khác trong dịch vụ.
                    </div>
                  )}
                </Form.Group>
              );
            })}

            {service?.fields?.find(f => f.fieldKey === 'notes')?.isEnabled && (
              <Form.Group className="mb-3">
                <Form.Label className="small fw-semibold text-secondary">{t('accounts.notes')}</Form.Label>
                <Form.Control as="textarea" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)}/>
              </Form.Group>
            )}

            {submitErr && <Alert variant="danger" className="py-2 small mb-0">{submitErr}</Alert>}
          </Modal.Body>

          <Modal.Footer className="border-0 pt-0">
            <Button variant="outline-secondary" onClick={onHide}>{t('common.cancel')}</Button>
            <Button variant="primary" type="submit" disabled={submitting || duplicate}>
              {submitting ? t('common.saving') : t('common.saveChanges')}
            </Button>
          </Modal.Footer>
        </Form>
      </div>
    </Modal>
  );
};

export default EditAccountModal;
