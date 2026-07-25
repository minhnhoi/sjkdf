import React, { useState } from 'react';
import { Card, Collapse, Button } from 'react-bootstrap';
import { FiLogIn, FiLogOut, FiPlus, FiEdit, FiTrash, FiEye, FiLock, FiCheck, FiX, FiActivity, FiChevronDown } from 'react-icons/fi';
import { useLanguage } from '../../context/LanguageContext';

const RecentActivity = ({ logs, defaultOpen = true }) => {
  const { t, language } = useLanguage();
  const [open, setOpen] = useState(defaultOpen);

  const getActionMeta = (action) => {
    switch (action) {
      case 'LOGIN': return { icon: <FiLogIn />, color: 'var(--success-color)' };
      case 'LOGOUT': return { icon: <FiLogOut />, color: 'var(--text-muted)' };
      case 'REGISTER':
      case 'CREATE_SERVICE':
      case 'CREATE_ACCOUNT': return { icon: <FiPlus />, color: 'var(--primary-color)' };
      case 'UPDATE_SERVICE':
      case 'UPDATE_ACCOUNT':
      case 'UPDATE_USER':
      case 'CHANGE_PASSWORD': return { icon: <FiEdit />, color: 'var(--warning-color)' };
      case 'DELETE_SERVICE':
      case 'DELETE_ACCOUNT':
      case 'DELETE_USER': return { icon: <FiTrash />, color: 'var(--danger-color)' };
      case 'VIEW_CREDENTIALS': return { icon: <FiEye />, color: 'var(--secondary-color)' };
      case 'REQUEST_ACCESS': return { icon: <FiLock />, color: '#8f12fd' };
      case 'APPROVE_REQUEST': return { icon: <FiCheck />, color: 'var(--success-color)' };
      case 'REJECT_REQUEST': return { icon: <FiX />, color: 'var(--danger-color)' };
      default: return { icon: <FiActivity />, color: 'var(--text-muted)' };
    }
  };

  const getActionText = (action) => t(`dashboard.actions.${action}`) || action;

  const formatTime = (dateStr) => {
    const d = new Date(dateStr);
    return d.toLocaleString(language === 'vi' ? 'vi-VN' : 'en-US', {
      hour: '2-digit', minute: '2-digit',
      day: '2-digit', month: '2-digit', year: 'numeric'
    });
  };

  const count = logs?.length || 0;

  return (
    <Card className="glass-panel border-0 shadow-sm">
      <Card.Body className="p-3 p-lg-4">
        <Button
          variant="link"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="w-100 d-flex align-items-center justify-content-between p-0 text-decoration-none"
          style={{ color: 'var(--text-primary)' }}
        >
          <span className="d-flex align-items-center gap-2 fw-bold" style={{ fontFamily: 'var(--font-heading)', fontSize: '0.95rem' }}>
            <FiActivity className="text-primary" />
            {t('dashboard.activeLogs')}
            {count > 0 && (
              <span className="badge rounded-pill bg-primary-subtle text-primary ms-1" style={{ fontSize: '0.7rem' }}>
                {count}
              </span>
            )}
          </span>
          <FiChevronDown
            style={{
              transition: 'transform 0.25s ease',
              transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
              color: 'var(--text-secondary)',
            }}
          />
        </Button>

        <Collapse in={open}>
          <div>
            <div className="pt-3 mt-2 border-top border-light-subtle">
              {!logs || logs.length === 0 ? (
                <p className="text-secondary small text-center py-4 mb-0">{t('dashboard.noActivity')}</p>
              ) : (
                <div className="timeline-wrapper" style={{ maxHeight: '400px', overflowY: 'auto', paddingRight: '5px' }}>
                  <div className="d-flex flex-column gap-3">
                    {logs.map((log) => {
                      const meta = getActionMeta(log.action);
                      return (
                      <div key={log._id} className="act-row d-flex gap-3 align-items-start border-bottom border-light-subtle pb-3 p-2">
                        <div className="act-icon" style={{ color: meta.color }}>
                          {meta.icon}
                        </div>
                        <div className="flex-grow-1 min-w-0">
                          <div className="d-flex align-items-center justify-content-between gap-2">
                            <strong className="text-dark small fw-semibold text-truncate">
                              <span className={log.userId?.role === 'admin' ? 'author-name--admin' : ''}>{log.userId?.displayName || 'System'}</span>
                            </strong>
                            <span className="text-muted" style={{ fontSize: '0.75rem' }}>
                              {formatTime(log.createdAt)}
                            </span>
                          </div>
                          <div className="text-secondary small mt-1">{log.details}</div>
                          <div className="text-muted mt-1" style={{ fontSize: '0.7rem' }}>
                            IP: {log.ipAddress || 'Unknown'} &bull; Action:{' '}
                            <span className="badge bg-light text-secondary border">{getActionText(log.action)}</span>
                          </div>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </Collapse>
      </Card.Body>
    </Card>
  );
};

export default RecentActivity;
