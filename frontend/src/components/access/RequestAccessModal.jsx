import React, { useState } from 'react';
import { Modal, Button, Form } from 'react-bootstrap';
import { useLanguage } from '../../context/LanguageContext';

const RequestAccessModal = ({ show, onHide, account, fieldKey, fieldLabel, onSubmit }) => {
  const { t } = useLanguage();
  const [reason, setReason] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!reason) return;
    onSubmit({
      accountId: account._id,
      serviceId: account.serviceId,
      fieldKey,
      reason,
    });
    setReason('');
  };

  return (
    <Modal show={show} onHide={onHide} centered contentClassName="border-0">
      <div className="custom-card p-4">
        <Modal.Header closeButton className="border-0 pb-0">
          <Modal.Title className="h5 fw-bold text-gradient" style={{ fontFamily: 'var(--font-heading)' }}>
            {t('accounts.requestAccess')}
          </Modal.Title>
        </Modal.Header>

        <Form onSubmit={handleSubmit}>
          <Modal.Body className="py-3">
            <div className="mb-3 bg-light p-3 rounded border">
              <div className="text-secondary small">
                {t('requests.accountLabel')}: <strong className="text-dark">{account?.label}</strong>
              </div>
              <div className="text-secondary small mt-1">
                {t('requests.fieldLabel')}: <strong className="text-dark">{fieldLabel}</strong>
              </div>
            </div>

            <Form.Group>
              <Form.Label className="small fw-semibold text-secondary">{t('requests.reason')}</Form.Label>
              <Form.Control
                as="textarea"
                rows={3}
                required
                placeholder={t('requests.reasonPlaceholder')}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Form.Group>
          </Modal.Body>

          <Modal.Footer className="border-0 pt-0">
            <Button variant="light" onClick={onHide} className="px-4 py-2 border">
              {t('common.cancel')}
            </Button>
            <Button type="submit" className="btn-gradient-primary border-0 px-4 py-2">
              {t('requests.sendRequest')}
            </Button>
          </Modal.Footer>
        </Form>
      </div>
    </Modal>
  );
};

export default RequestAccessModal;
