import React from 'react';
import { createPortal } from 'react-dom';
import { Toast, ToastContainer } from 'react-bootstrap';
import { useLanguage } from '../../context/LanguageContext';
import { FiCheckCircle, FiXCircle, FiAlertCircle, FiInfo } from 'react-icons/fi';

const ToastNotification = ({ show, onClose, message, type = 'success' }) => {
  const { t } = useLanguage();
  const getIcon = () => {
    switch (type) {
      case 'success':
        return <FiCheckCircle className="text-success me-2 fs-5" />;
      case 'error':
        return <FiXCircle className="text-danger me-2 fs-5" />;
      case 'warning':
        return <FiAlertCircle className="text-warning me-2 fs-5" />;
      case 'info':
      default:
        return <FiInfo className="text-info me-2 fs-5" />;
    }
  };

  const getBorderColor = () => {
    switch (type) {
      case 'success':
        return 'border-success';
      case 'error':
        return 'border-danger';
      case 'warning':
        return 'border-warning';
      case 'info':
      default:
        return 'border-info';
    }
  };

  if (typeof document === 'undefined') return null;
  return createPortal(
    <ToastContainer
      className="p-3"
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        zIndex: 2147483000,
        pointerEvents: 'none',
      }}
    >
      <Toast
        show={show}
        onClose={onClose}
        delay={3000}
        autohide
        className={`glass-panel border-start border-4 ${getBorderColor()}`}
        style={{ minWidth: '250px', pointerEvents: 'auto' }}
      >
        <Toast.Header className="bg-transparent border-0 pt-3 pb-2 text-dark">
          <div className="d-flex align-items-center me-auto">
            {getIcon()}
            <strong className="text-gradient fw-bold" style={{ fontFamily: 'var(--font-heading)' }}>
              {t('common.notice')?.toUpperCase() || 'NOTICE'}
            </strong>
          </div>
        </Toast.Header>
        <Toast.Body className="pb-3 text-secondary pt-0">
          {message}
        </Toast.Body>
      </Toast>
    </ToastContainer>,
    document.body
  );
};

export default ToastNotification;
