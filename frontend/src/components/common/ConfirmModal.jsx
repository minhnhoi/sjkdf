import React from 'react';
import { Modal, Button } from 'react-bootstrap';
import { useLanguage } from '../../context/LanguageContext';
import { sweepModalArtifacts } from '../../hooks/useModalBackdropCleanup';

const ConfirmModal = ({ show, onHide, onConfirm, title, message, variant = 'danger' }) => {
  const { t } = useLanguage();

  const handleConfirm = () => {
    try {
      const result = onConfirm?.();
      if (result?.finally) {
        result.finally(() => window.setTimeout(sweepModalArtifacts, 0)).catch(() => {});
      } else {
        window.setTimeout(sweepModalArtifacts, 0);
      }
    } catch {
      window.setTimeout(sweepModalArtifacts, 0);
    }
  };

  return (
    <Modal
      show={show}
      onHide={onHide}
      animation={false}
      onExited={sweepModalArtifacts}
      centered
      restoreFocus={false}
      className="glass-panel"
      contentClassName="bg-transparent border-0"
    >
      <div className="custom-card p-4">
        <Modal.Header closeButton className="border-0 pb-0">
          <Modal.Title className="h5" style={{ fontFamily: 'var(--font-heading)' }}>
            {title || t('common.confirmDeleteTitle')}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="py-3">
          <p className="text-secondary mb-0">{message || t('common.confirmDeleteMsg')}</p>
        </Modal.Body>
        <Modal.Footer className="border-0 pt-0">
          <Button variant="light" onClick={onHide} className="px-4 py-2 border">
            {t('common.cancel')}
          </Button>
          <Button variant={variant} onClick={handleConfirm} className="px-4 py-2">
            {variant === 'danger' ? t('common.delete') : t('common.save')}
          </Button>
        </Modal.Footer>
      </div>
    </Modal>
  );
};

export default ConfirmModal;
