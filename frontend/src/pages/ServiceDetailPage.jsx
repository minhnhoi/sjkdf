import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Container, Tab, Tabs, Button, Row, Col, Badge, Modal, Form } from 'react-bootstrap';
import { FiPlus, FiSettings, FiShield, FiArrowLeft, FiTrash, FiFileText, FiEdit, FiLock, FiUnlock, FiCheck, FiX, FiGlobe } from 'react-icons/fi';
import * as FiIcons from 'react-icons/fi';
import AppLayout from '../components/layout/AppLayout';
import AccountList from '../components/accounts/AccountList';
import AddAccountModal from '../components/accounts/AddAccountModal';
import EditAccountModal from '../components/accounts/EditAccountModal';
import RequestAccessModal from '../components/access/RequestAccessModal';
import ServiceSettings from '../components/services/ServiceSettings';
import CreateServiceModal from '../components/services/CreateServiceModal';
import SearchBar from '../components/common/SearchBar';
import ToastNotification from '../components/common/ToastNotification';
import ConfirmModal from '../components/common/ConfirmModal';
import LoadingSpinner from '../components/common/LoadingSpinner';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import useRealtime from '../hooks/useRealtime';
import api from '../api/axios';

const ServiceDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const { t } = useLanguage();

  const [service, setService] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState('accounts');
  const [loading, setLoading] = useState(true);

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showAccDeleteConfirm, setShowAccDeleteConfirm] = useState(false);
  const [showEditServiceModal, setShowEditServiceModal] = useState(false);
  const [otherServices, setOtherServices] = useState([]);  // dùng để tránh chọn màu trùng

  // Selected records for action
  const [selectedAccount, setSelectedAccount] = useState(null);
  const [selectedFieldKey, setSelectedFieldKey] = useState('');
  const [selectedFieldLabel, setSelectedFieldLabel] = useState('');
  const [accountToDelete, setAccountToDelete] = useState(null);

  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

  // Yêu cầu quyền quản trị (service admin) cho service PUBLIC
  const [myAccess, setMyAccess] = useState(null); // { _id, status } | null
  const [pendingReqs, setPendingReqs] = useState([]); // admin xem
  const [showRequestAdminModal, setShowRequestAdminModal] = useState(false);
  const [requestReason, setRequestReason] = useState('');

  // Có quyền thao tác (thêm/sửa/xoá tài khoản) — global admin hoặc đã được duyệt
  // Service public: mọi user đã đăng nhập đều có quyền thao tác đầy đủ (không cần duyệt).
  const canManage = isAdmin || (service?.isPublic && !service?.isLocked) || (myAccess && myAccess.status === 'approved');


  const fetchServiceData = async () => {
    try {
      const serviceRes = await api.get(`/services/${id}`);
      if (serviceRes.data.success) {
        setService(serviceRes.data.service);

        // Nếu service bị khóa và user không phải admin: bỏ qua fetch accounts
        // (backend sẽ trả 403 SERVICE_LOCKED). Hiển thị trạng thái khoá ở UI.
        const svc = serviceRes.data.service;
        if (svc?.isLocked && !isAdmin) {
          setAccounts([]);
        } else {
          try {
            const accountsRes = await api.get(`/accounts/service/${id}`);
            if (accountsRes.data.success) setAccounts(accountsRes.data.accounts);
          } catch (accErr) {
            if (accErr?.response?.data?.code === 'SERVICE_LOCKED') {
              setAccounts([]);
            } else {
              throw accErr;
            }
          }
        }
      }
    } catch (err) {
      setToast({ show: true, message: t('services.loadFailed'), type: 'error' });
      navigate('/dashboard');
    } finally {
      setLoading(false);
    }
  };

  // Fetch trạng thái yêu cầu quyền quản trị của user hiện tại + list pending (admin)
  const fetchServiceAccess = async () => {
    try {
      const r = await api.get(`/service-access/mine/${id}`);
      setMyAccess(r.data?.request || null);
    } catch (_) { setMyAccess(null); }
    if (isAdmin) {
      try {
        const r = await api.get(`/service-access`, { params: { serviceId: id, status: 'pending' } });
        setPendingReqs(r.data?.requests || []);
      } catch (_) { setPendingReqs([]); }
    }
  };

  useEffect(() => {
    fetchServiceData();
    fetchServiceAccess();
  }, [id]);

  // Realtime: refresh khi có thay đổi service/account thuộc service này
  useRealtime({
    'accounts:changed': () => fetchServiceData(),
    'services:changed': () => fetchServiceData(),
    'access:changed':   () => fetchServiceData(),
    'claim:changed':    () => fetchServiceData(),
    'service-access:changed': () => fetchServiceAccess(),
  }, [id], { rooms: [`service:${id}`] });

  const handleSubmitServiceAccess = async () => {
    try {
      const r = await api.post('/service-access', { serviceId: id, reason: requestReason });
      if (r.data?.success) {
        setToast({ show: true, message: r.data.message || 'Đã gửi yêu cầu', type: 'success' });
        setShowRequestAdminModal(false);
        setRequestReason('');
        fetchServiceAccess();
      }
    } catch (err) {
      setToast({ show: true, message: err.response?.data?.message || 'Gửi yêu cầu thất bại', type: 'error' });
    }
  };

  const handleCancelMyAccess = async () => {
    if (!myAccess?._id) return;
    try {
      await api.delete(`/service-access/${myAccess._id}`);
      setToast({ show: true, message: 'Đã huỷ yêu cầu', type: 'success' });
      fetchServiceAccess();
    } catch (err) {
      setToast({ show: true, message: err.response?.data?.message || 'Huỷ thất bại', type: 'error' });
    }
  };

  const handleReviewAccess = async (reqId, action) => {
    try {
      const r = await api.put(`/service-access/${reqId}/review`, { action });
      if (r.data?.success) {
        setToast({ show: true, message: r.data.message, type: 'success' });
        fetchServiceAccess();
      }
    } catch (err) {
      setToast({ show: true, message: err.response?.data?.message || 'Thao tác thất bại', type: 'error' });
    }
  };


  const handleAddAccount = async (accountData) => {
    try {
      const response = await api.post('/accounts', accountData);
      if (response.data.success) {
        setToast({ show: true, message: response.data.message, type: 'success' });
        setShowAddModal(false);
        fetchServiceData(); // Refresh list
      }
    } catch (err) {
      setToast({ show: true, message: err.response?.data?.message || t('accounts.createFailed'), type: 'error' });
    }
  };

  const handleEditAccount = async (accId, accountData) => {
    try {
      const response = await api.put(`/accounts/${accId}`, accountData);
      if (response.data.success) {
        setToast({ show: true, message: response.data.message, type: 'success' });
        setShowEditModal(false);
        fetchServiceData(); // Refresh list
      }
    } catch (err) {
      setToast({ show: true, message: err.response?.data?.message || t('accounts.updateFailed'), type: 'error' });
    }
  };

  const handleOpenEdit = (account) => {
    setSelectedAccount(account);
    setShowEditModal(true);
  };

  const handleOpenRequest = (fieldKey, fieldLabel, account) => {
    if (account) setSelectedAccount(account);
    setSelectedFieldKey(fieldKey);
    setSelectedFieldLabel(fieldLabel);
    setShowRequestModal(true);
  };

  const handleRequestAccessSubmit = async (requestData) => {
    try {
      const response = await api.post('/access-requests', requestData);
      if (response.data.success) {
        setToast({ show: true, message: response.data.message, type: 'success' });
        setShowRequestModal(false);
        fetchServiceData(); // Refresh indicators
      }
    } catch (err) {
      setToast({ show: true, message: err.response?.data?.message || t('requests.processFailed'), type: 'error' });
    }
  };

  const handleDeleteService = async () => {
    setShowDeleteConfirm(false);
    try {
      const response = await api.delete(`/services/${id}`);
      if (response.data.success) {
        navigate('/dashboard');
      }
    } catch (err) {
      setShowDeleteConfirm(false);
      setToast({ show: true, message: t('services.deleteFailed'), type: 'error' });
    }
  };

  const handleUpdateService = async (serviceData) => {
    try {
      const response = await api.put(`/services/${id}`, serviceData);
      if (response.data.success) {
        setToast({ show: true, message: response.data.message || 'Đã cập nhật dịch vụ', type: 'success' });
        setShowEditServiceModal(false);
        fetchServiceData();
        return true;
      }
      return false;
    } catch (err) {
      setToast({ show: true, message: err.response?.data?.message || 'Cập nhật dịch vụ thất bại', type: 'error' });
      return false;
    }
  };

  const handleOpenEditService = async () => {
    // Lấy màu các dịch vụ khác để nút "ngẫu nhiên" tránh trùng.
    try {
      const r = await api.get('/services');
      if (r.data?.success) {
        setOtherServices((r.data.services || []).filter(s => String(s._id) !== String(id)));
      }
    } catch (_) { setOtherServices([]); }
    setShowEditServiceModal(true);
  };

  const handleDeleteAccount = async () => {
    if (!accountToDelete) return;
    const deleteId = accountToDelete;
    setShowAccDeleteConfirm(false);
    try {
      const response = await api.delete(`/accounts/${deleteId}`);
      if (response.data.success) {
        setAccountToDelete(null);
        setToast({ show: true, message: response.data.message, type: 'success' });
        fetchServiceData();
      }
    } catch (err) {
      setShowAccDeleteConfirm(false);
      setAccountToDelete(null);
      setToast({ show: true, message: t('accounts.deleteFailed'), type: 'error' });
    }
  };

  const handleOpenDeleteAccount = (accId) => {
    setAccountToDelete(accId);
    setShowAccDeleteConfirm(true);
  };

  const handleCopyAlert = (msg) => {
    setToast({ show: true, message: msg, type: 'success' });
  };

  const handleToastAlert = (msg, type) => {
    setToast({ show: true, message: msg, type });
  };

  // Filter accounts by search keyword
  const filteredAccounts = accounts.filter(acc => 
    acc.label.toLowerCase().includes(searchTerm.toLowerCase()) || 
    acc.data.some(d => d.value.toLowerCase().includes(searchTerm.toLowerCase()))
  );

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

      <Container fluid className="px-0">
        {/* Navigation Breadcrumb */}
        <div className="mb-4 d-flex align-items-center justify-content-between">
          <Button 
            variant="link" 
            className="text-secondary p-0 d-flex align-items-center gap-2 text-decoration-none"
            onClick={() => navigate('/dashboard')}
          >
            <FiArrowLeft /> {t("services.backToDashboard")}
          </Button>
          
          {isAdmin && (
            <div className="d-flex gap-2">
              <Button
                variant="outline-primary"
                size="sm"
                onClick={handleOpenEditService}
                className="d-flex align-items-center gap-1"
                title={t('services.editBtn') || 'Sửa dịch vụ'}
              >
                <FiEdit /> {t('services.editBtn') || 'Sửa'}
              </Button>
              <Button
                variant="outline-danger"
                size="sm"
                onClick={() => setShowDeleteConfirm(true)}
                className="d-flex align-items-center gap-1"
              >
                <FiTrash /> {t("services.deleteBtn")}
              </Button>
            </div>
          )}
        </div>

        {service?.isLocked && !isAdmin && (
          <div className="mb-3 p-3 d-flex align-items-center gap-2" style={{
            background: 'rgba(239, 68, 68, 0.08)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            color: '#b91c1c',
            borderRadius: 12,
            fontWeight: 600,
          }}>
            <FiLock /> Danh mục dịch vụ này đang bị khóa. Bạn chỉ có thể xem, không thể thao tác.
          </div>
        )}

        {/* Public service info banner — mọi user đều có toàn quyền xem/thêm/sửa/xoá */}
        {service?.isPublic && !isAdmin && !service?.isLocked && (
          <div className="mb-3 p-3 d-flex align-items-center gap-2" style={{
            background: 'rgba(34,197,94,0.10)',
            border: '1px solid rgba(34,197,94,0.5)',
            color: '#166534',
            borderRadius: 12,
            fontWeight: 600,
          }}>
            <FiGlobe />
            <span>Dịch vụ Public — mọi người đều có thể xem đầy đủ thông tin và thêm/sửa/xoá tài khoản trong danh mục này.</span>
          </div>
        )}


        {/* Admin: xem yêu cầu pending cho service này */}
        {isAdmin && pendingReqs.length > 0 && (
          <div className="mb-3 p-3" style={{
            background: 'rgba(250, 204, 21, 0.10)',
            border: '1px solid rgba(234, 179, 8, 0.45)',
            borderRadius: 12,
          }}>
            <div className="fw-bold mb-2 d-flex align-items-center gap-2">
              <FiUnlock /> Yêu cầu quyền quản trị đang chờ ({pendingReqs.length})
            </div>
            <div className="d-flex flex-column gap-2">
              {pendingReqs.map((r) => (
                <div key={r._id} className="d-flex align-items-center justify-content-between gap-2 p-2 rounded" style={{ background: 'rgba(255,255,255,0.6)', border: '1px solid var(--border-color)' }}>
                  <div className="small">
                    <div className="fw-semibold">{r.requesterId?.displayName || r.requesterId?.email || 'User'}</div>
                    <div className="text-muted">{r.reason || '(không có lý do)'}</div>
                  </div>
                  <div className="d-flex gap-2">
                    <Button size="sm" variant="success" className="d-flex align-items-center gap-1" onClick={() => handleReviewAccess(r._id, 'approve')}>
                      <FiCheck /> Duyệt
                    </Button>
                    <Button size="sm" variant="outline-danger" className="d-flex align-items-center gap-1" onClick={() => handleReviewAccess(r._id, 'reject')}>
                      <FiX /> Từ chối
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Dynamic header cards */}
        <div 
          className="glass-panel p-4 mb-5 position-relative overflow-hidden custom-card border-0 shadow"
          style={{ borderLeft: `6px solid ${service?.color || '#6c63ff'}` }}
        >
          <div className="d-flex align-items-center gap-3">
            {(() => {
              const ic = service?.icon || 'FiGlobe';
              const isImg = typeof ic === 'string' && (/^https?:\/\//i.test(ic) || ic.startsWith('data:'));
              return (
                <div
                  className="fs-3 rounded d-flex align-items-center justify-content-center overflow-hidden"
                  style={{
                    backgroundColor: isImg ? '#fff' : `${service?.color || '#6c63ff'}15`,
                    color: service?.color || '#6c63ff',
                    width: '56px', height: '56px',
                    border: isImg ? '1px solid var(--border-color)' : 'none',
                  }}
                >
                  {isImg
                    ? <img src={ic} alt={service?.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : React.createElement(FiIcons[ic] || FiIcons.FiGlobe)}
                </div>
              );
            })()}
            <div>
              <h2 className="h4 fw-extrabold text-dark mb-1" style={{ fontFamily: 'var(--font-heading)' }}>
                {service?.name}
              </h2>
              <p className="text-secondary small mb-0">{service?.description}</p>
            </div>
          </div>
        </div>

        <Tabs 
          activeKey={activeTab} 
          onSelect={(k) => setActiveTab(k)} 
          className="custom-tabs mb-4 border-0"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          <Tab 
            eventKey="accounts" 
            title={
              <span className="d-flex align-items-center gap-2 px-3 py-2">
                <FiShield /> {t('accounts.title')} <Badge bg="light" className="text-dark border">{accounts.length}</Badge>
              </span>
            }
          >
            <Row className="g-4 mt-2">
              <Col lg={8}>
                <div className="d-flex justify-content-between align-items-center mb-4 gap-3">
                  <div className="flex-grow-1">
                    <SearchBar value={searchTerm} onChange={setSearchTerm} />
                  </div>
                  {canManage && (
                    <Button 
                      className="btn-gradient-primary border-0 d-flex align-items-center gap-2 py-2 px-3 flex-shrink-0"
                      onClick={() => setShowAddModal(true)}
                    >
                      <FiPlus /> {t('accounts.addBtn')}
                    </Button>
                  )}
                </div>

                <AccountList
                  accounts={filteredAccounts}
                  service={service}
                  onEdit={handleOpenEdit}
                  onDelete={handleOpenDeleteAccount}
                  onRequestAccess={handleOpenRequest}
                  onCopySuccess={handleCopyAlert}
                  onAddClick={canManage ? () => setShowAddModal(true) : null}
                  canManage={canManage}
                />

              </Col>
            </Row>
          </Tab>

          <Tab
            eventKey="settings"
            disabled={!isAdmin}
            title={
              <span
                className="d-flex align-items-center gap-2 px-3 py-2"
                style={!isAdmin ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
                title={!isAdmin ? 'Chỉ quản trị viên mới có thể cấu hình dịch vụ' : undefined}
              >
                <FiSettings /> {t("services.settingsTab")}
                {!isAdmin && <FiLock className="ms-1" style={{ fontSize: '0.85em' }} />}
              </span>
            }
          >
            {isAdmin && (
              <div className="mt-4">
                <ServiceSettings
                  service={service}
                  onUpdateSuccess={fetchServiceData}
                  onToast={handleToastAlert}
                />
              </div>
            )}
          </Tab>

        </Tabs>
      </Container>

      {/* Dynamic modals configurations */}
      {service && (
        <AddAccountModal
          show={showAddModal}
          onHide={() => setShowAddModal(false)}
          service={service}
          onSubmit={handleAddAccount}
        />
      )}

      {service && selectedAccount && (
        <EditAccountModal
          show={showEditModal}
          onHide={() => {
            setShowEditModal(false);
            setSelectedAccount(null);
          }}
          service={service}
          account={selectedAccount}
          onSubmit={handleEditAccount}
        />
      )}

      {selectedAccount && (
        <RequestAccessModal
          show={showRequestModal}
          onHide={() => setShowRequestModal(false)}
          account={selectedAccount}
          fieldKey={selectedFieldKey}
          fieldLabel={selectedFieldLabel}
          onSubmit={handleRequestAccessSubmit}
        />
      )}

      {/* Delete service confirm */}
      <ConfirmModal
        show={showDeleteConfirm}
        onHide={() => setShowDeleteConfirm(false)}
        onConfirm={handleDeleteService}
        title={t("services.deleteConfirmTitle")}
        message={t("services.deleteConfirmMsg")}
      />

      {/* Delete account confirm */}
      <ConfirmModal
        show={showAccDeleteConfirm}
        onHide={() => setShowAccDeleteConfirm(false)}
        onConfirm={handleDeleteAccount}
        title={t("accounts.deleteConfirmTitle")}
        message={t("accounts.deleteConfirmMsg")}
      />

      {/* Edit service — dùng lại modal Create ở chế độ edit (prefill từ service hiện tại) */}
      {service && (
        <CreateServiceModal
          show={showEditServiceModal}
          onHide={() => setShowEditServiceModal(false)}
          onSubmit={handleUpdateService}
          initialService={service}
          existingColors={otherServices.map(s => s.color).filter(Boolean)}
        />
      )}

      <Modal show={showRequestAdminModal} onHide={() => setShowRequestAdminModal(false)} centered>
        <Modal.Header closeButton>
          <Modal.Title>Xin quyền quản trị dịch vụ</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className="mb-2">
            Bạn đang yêu cầu quyền <b>quản trị</b> cho dịch vụ <b>{service?.name}</b>.
            Khi được duyệt, bạn có thể thêm/sửa/xoá tài khoản trong danh mục này. Quyền chỉ áp cho dịch vụ này.
          </p>
          <Form.Label className="small fw-semibold mb-1">Lý do (không bắt buộc)</Form.Label>
          <Form.Control
            as="textarea"
            rows={3}
            value={requestReason}
            onChange={(e) => setRequestReason(e.target.value)}
            placeholder="Ví dụ: Mình phụ trách vận hành dịch vụ này…"
          />
        </Modal.Body>
        <Modal.Footer>
          <Button variant="light" className="border" onClick={() => setShowRequestAdminModal(false)}>Huỷ</Button>
          <Button variant="primary" onClick={handleSubmitServiceAccess}>Gửi yêu cầu</Button>
        </Modal.Footer>
      </Modal>

    </AppLayout>

  );
};

export default ServiceDetailPage;
