import React from 'react';
import { Card, Button } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import * as FiIcons from 'react-icons/fi';
import { FiGlobe, FiArrowUpRight, FiUsers, FiLock } from 'react-icons/fi';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { translateFieldLabel } from '../../utils/fieldLabel';
import { isImageIcon } from '../../utils/serviceIcon';

const hexToRgb = (hex) => {
  const h = (hex || '#6c63ff').replace('#', '');
  const bigint = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return { r: (bigint >> 16) & 255, g: (bigint >> 8) & 255, b: bigint & 255 };
};

const ServiceCard = ({ service, index = 0 }) => {
  const { t } = useLanguage();
  const { isAdmin } = useAuth();
  const locked = !!service.isLocked;
  const blockUser = locked && !isAdmin;
  const color = service.color || '#6c63ff';
  const { r, g, b } = hexToRgb(color);
  const iconIsImage = isImageIcon(service.icon);
  const IconComponent = iconIsImage ? null : (FiIcons[service.icon] || FiGlobe);
  const enabledFields = (service.fields || []).filter(f => f.isEnabled);

  return (
    <div
      className={`service-card-wrap animate-slide-up${blockUser ? ' service-card-wrap--locked' : ''}`}
      style={{
        '--svc-color': color,
        '--svc-rgb': `${r}, ${g}, ${b}`,
        animationDelay: `${index * 60}ms`,
        height: '100%',
        ...(blockUser ? { filter: 'grayscale(0.55)', opacity: 0.85 } : {}),
      }}
    >
      <Card className="service-card border-0 h-100 position-relative overflow-hidden">
        <span className="service-card__glow" aria-hidden="true" />
        {locked && (
          <span
            title="Danh mục đã khóa — chỉ admin truy cập"
            style={{
              position: 'absolute', top: 10, right: 10, zIndex: 3,
              display: 'inline-flex', alignItems: 'center', gap: 4,
              padding: '3px 8px', borderRadius: 999,
              background: 'rgba(239, 68, 68, 0.12)',
              color: '#ef4444',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              fontSize: 11, fontWeight: 700,
            }}
          >
            <FiLock size={11} /> LOCKED
          </span>
        )}
        <Card.Body className="p-4 d-flex flex-column h-100 position-relative">
          <div className="d-flex align-items-start justify-content-between mb-3">
            <div className={`service-card__icon${iconIsImage ? ' service-card__icon--img' : ''}`}>
              {iconIsImage ? (
                <img src={service.icon} alt={service.name} />
              ) : (
                <IconComponent />
              )}
            </div>
            <span className="service-card__count" title={`${service.accountCount || 0} accounts`}>
              <FiUsers size={12} />
              <strong>{service.accountCount || 0}</strong>
            </span>
          </div>

          <Card.Title className="service-card__title mb-1 text-truncate">
            {service.name}
          </Card.Title>

          <Card.Text className="service-card__desc mb-3">
            {service.description || t('common.noData')}
          </Card.Text>

          {enabledFields.length > 0 && (
            <div className="service-card__chips mb-3">
              {enabledFields.slice(0, 3).map((f) => (
                <span key={f.fieldKey} className="service-card__chip">{translateFieldLabel(f, t)}</span>
              ))}
              {enabledFields.length > 3 && (
                <span className="service-card__chip service-card__chip--more">+{enabledFields.length - 3}</span>
              )}
            </div>
          )}

          <div className="mt-auto">
            {blockUser ? (
              <Button
                type="button"
                disabled
                className="service-card__cta w-100 border-0 d-flex align-items-center justify-content-center gap-2"
                title="Danh mục dịch vụ này đang bị khóa"
                style={{ background: '#9ca3af', cursor: 'not-allowed' }}
                onClick={(e) => e.preventDefault()}
              >
                <FiLock /> <span>Đã khóa</span>
              </Button>
            ) : (
              <Button
                as={Link}
                to={`/services/${service._id}`}
                className="service-card__cta w-100 border-0 d-flex align-items-center justify-content-center gap-2"
              >
                <span>{t('services.openDirectory')}</span>
                <FiArrowUpRight />
              </Button>
            )}
          </div>
        </Card.Body>
      </Card>
    </div>
  );
};

export default ServiceCard;
