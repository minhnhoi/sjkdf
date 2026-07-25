import React, { useState, useEffect } from 'react';
import { Container, Row, Col, Button } from 'react-bootstrap';
import { FiPlus } from 'react-icons/fi';
import AppLayout from '../components/layout/AppLayout';
import StatsCards from '../components/dashboard/StatsCards';
import ServiceGrid from '../components/dashboard/ServiceGrid';
import RecentActivity from '../components/dashboard/RecentActivity';
import CreateServiceModal from '../components/services/CreateServiceModal';
import ToastNotification from '../components/common/ToastNotification';
import LoadingSpinner from '../components/common/LoadingSpinner';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import useRealtime from '../hooks/useRealtime';
import LivePill from '../components/common/LivePill';
import MarqueeBanner from '../components/banner/MarqueeBanner';
import api from '../api/axios';

const DashboardPage = () => {
  const { isAdmin, user } = useAuth();
  const { t } = useLanguage();

  const [stats, setStats] = useState(null);
  const [services, setServices] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

  const fetchDashboardData = async () => {
    try {
      const statsRes = await api.get('/dashboard/stats');
      const servicesRes = await api.get('/services');
      
      if (statsRes.data.success) {
        setStats(statsRes.data.stats);
        setLogs(statsRes.data.recentActivity || []);
      }
      
      if (servicesRes.data.success) {
        setServices(servicesRes.data.services);
      }
    } catch (err) {
      console.error('Error fetching dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  // Cập nhật realtime khi có bất kỳ user nào thao tác (server phải emit các event này)
  useRealtime({
    'dashboard:changed': () => fetchDashboardData(),
    'services:changed': () => fetchDashboardData(),
    'accounts:changed': () => fetchDashboardData(),
    'access:changed': () => fetchDashboardData(),
  }, []);

  const handleCreateService = async (serviceData) => {
    try {
      const response = await api.post('/services', serviceData);
      if (response.data.success) {
        setToast({ show: true, message: response.data.message, type: 'success' });
        setShowCreateModal(false);
        fetchDashboardData(); // Refresh grid
        return true;
      }
      return false;
    } catch (err) {
      setToast({ show: true, message: err.response?.data?.message || t('services.createFailed'), type: 'error' });
      return false;
    }
  };

  if (loading) {
    return <LoadingSpinner fullScreen />;
  }

  return (
    <AppLayout>
      <ToastNotification 
        show={toast.show} 
        onClose={() => setToast({ ...toast, show: false })}
        message={toast.message}
        type={toast.type}
      />
      
      <Container fluid className="px-0 dashboard-neon">
        <MarqueeBanner />

        {/* Welcome Section */}
        <div className="neon-welcome mb-4">
          <div className="d-flex align-items-center justify-content-between flex-wrap gap-2">
            <div className="min-w-0">
              <h2 className="h3 mb-1">
                {t('dashboard.welcome')} {user?.displayName}!
              </h2>
              <p className="text-secondary small mb-0">{t('dashboard.subtitle')}</p>
            </div>
            <LivePill />
          </div>
        </div>

        {/* Stats Summary cards */}
        <StatsCards stats={stats} />

        {/* Directories grid */}
        <div className="d-flex justify-content-between align-items-center mb-3 mt-4 flex-wrap gap-2">
          <h4 className="neon-section-title h5 mb-0">
            {t('services.title')}
          </h4>
          {isAdmin && (
            <Button 
              className="btn-gradient-primary border-0 d-flex align-items-center gap-2"
              onClick={() => setShowCreateModal(true)}
            >
              <FiPlus /> {t('services.createBtn')}
            </Button>
          )}
        </div>

        <Row className="g-4 mb-5 service-grid-wrap">
          <Col xs={12} lg={8}>
            <ServiceGrid 
              services={services} 
              onCreateClick={() => setShowCreateModal(true)} 
            />
          </Col>
          <Col xs={12} lg={4} className="dashboard-side-col">
            <RecentActivity logs={logs} />
          </Col>
        </Row>
      </Container>


      {/* Service creation modal */}
      <CreateServiceModal
        show={showCreateModal}
        onHide={() => setShowCreateModal(false)}
        onSubmit={handleCreateService}
        existingColors={(services || []).map(s => s.color).filter(Boolean)}
      />
    </AppLayout>
  );
};

export default DashboardPage;
