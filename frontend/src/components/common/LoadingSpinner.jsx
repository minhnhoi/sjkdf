import React from 'react';
import { Spinner } from 'react-bootstrap';
import { useLanguage } from '../../context/LanguageContext';

const LoadingSpinner = ({ fullScreen = false }) => {
  const { t } = useLanguage();
  if (fullScreen) {
    return (
      <div
        className="d-flex justify-content-center align-items-center"
        style={{ minHeight: '100vh', backgroundColor: 'var(--bg-color)', width: '100vw', position: 'fixed', top: 0, left: 0, zIndex: 9999 }}
      >
        <div className="text-center">
          <Spinner animation="border" role="status" variant="primary" style={{ width: '3.5rem', height: '3.5rem' }} />
          <div className="mt-3 text-secondary" style={{ fontFamily: 'var(--font-heading)' }}>
            {t('loading.portal')}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="d-flex justify-content-center align-items-center py-5">
      <Spinner animation="border" role="status" variant="primary" />
    </div>
  );
};

export default LoadingSpinner;
