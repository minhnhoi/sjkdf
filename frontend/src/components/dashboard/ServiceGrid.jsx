import React from 'react';
import { Row, Col } from 'react-bootstrap';
import ServiceCard from './ServiceCard';
import EmptyState from '../common/EmptyState';
import { useLanguage } from '../../context/LanguageContext';

const ServiceGrid = ({ services, onCreateClick }) => {
  const { t } = useLanguage();

  if (!services || services.length === 0) {
    return (
      <EmptyState
        message={t('services.noServices')}
        buttonText={t('services.createBtn')}
        onClick={onCreateClick}
      />
    );
  }

  return (
    <Row className="g-3 g-lg-4">
      {services.map((service, idx) => (
        <Col key={service._id} xs={12} sm={6} lg={4} xl={3}>
          <ServiceCard service={service} index={idx} />
        </Col>
      ))}
    </Row>
  );
};

export default ServiceGrid;
