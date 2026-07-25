import React from 'react';
import { Button } from 'react-bootstrap';
import { FiInbox } from 'react-icons/fi';
import { useLanguage } from '../../context/LanguageContext';

const EmptyState = ({ message, buttonText, onClick }) => {
  const { t } = useLanguage();
  return (
    <div className="text-center py-5 glass-panel p-5">
      <div className="text-gradient mb-3" style={{ fontSize: '4rem' }}>
        <FiInbox />
      </div>
      <h3 className="h5" style={{ fontFamily: 'var(--font-heading)' }}>
        {t('common.noData')}
      </h3>
      <p className="text-secondary mb-4 mx-auto" style={{ maxWidth: '400px' }}>
        {message || t('common.noDataMsg')}
      </p>
      {buttonText && onClick && (
        <Button onClick={onClick} className="btn-gradient-primary">
          {buttonText}
        </Button>
      )}
    </div>
  );
};

export default EmptyState;
