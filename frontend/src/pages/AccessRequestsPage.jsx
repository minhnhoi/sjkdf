import React, { useState, useEffect } from 'react';
import { Container, Table, Badge, Button, Form, Tab, Tabs, Modal } from 'react-bootstrap';
import { FiLock, FiCheck, FiX, FiClock, FiTrash2 } from 'react-icons/fi';
import AppLayout from '../components/layout/AppLayout';
import ToastNotification from '../components/common/ToastNotification';
import ConfirmModal from '../components/common/ConfirmModal';
import LoadingSpinner from '../components/common/LoadingSpinner';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import api from '../api/axios';
import { PERMISSION_CATEGORIES, permissionLabel, REQUEST_ALL_KEY, ALL_PERMISSION_KEYS } from '../utils/permissionFields';
import LivePill from '../components/common/LivePill';
import { sweepModalArtifacts } from '../hooks/useModalBackdropCleanup';

const AccessRequestsPage = () => {
  const { isAdmin } = useAuth();
  const { t, language } = useLanguage();

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('pending');
  const [selectedIds, setSelectedIds] = useState([]);
  const [durationHours, setDurationHours] = useState(720); // mặc định 1 tháng
  const [grantSel, setGrantSel] = useState({}); // { [requestId]: string[] }

  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const [cancelModal, setCancelModal] = useState({ show: false, id: null });
  const [revokeModal, setRevokeModal] = useState({ show: false, id: null, reason: '' });

  const fetchRequests = async () => {
    try {
      const res = await api.get('/access-requests');
      if (res.data.success) {
        setRequests(res.data.requests);
        // Khởi tạo lựa chọn nhóm quyền mặc định cho các yêu cầu đang chờ
        const sel = {};
        res.data.requests.forEach((r) => {
          if (r.status !== 'pending') return;
          sel[r._id] = r.fieldKey === REQUEST_ALL_KEY
            ? [...ALL_PERMISSION_KEYS]
            : (r.grantedFields && r.grantedFields.length ? r.grantedFields : [r.fieldKey]);
        });
        setGrantSel(sel);
      }
    } catch {
      setToast({ show: true, message: t('requests.loadFailed'), type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchRequests(); }, []);

  const handleReview = async (id, status) => {
    try {
      const res = await api.put(`/access-requests/${id}`, {
        status,
        durationHours: status === 'approved' ? durationHours : 0,
        grantedFields: status === 'approved' ? (grantSel[id] || []) : undefined,
      });
      if (res.data.success) {
        setToast({
          show: true,
          message: status === 'approved' ? t('requests.approveSuccess') : t('requests.rejectSuccess'),
          type: 'success',
        });
        fetchRequests();
      }
    } catch (err) {
      setToast({ show: true, message: err.response?.data?.message || t('requests.processFailed'), type: 'error' });
    }
  };

  const handleCancel = async () => {
    if (!cancelModal.id) return;
    const requestId = cancelModal.id;
    setCancelModal({ show: false, id: null });
    try {
      const res = await api.delete(`/access-requests/${requestId}`);
      if (res.data.success) {
        setToast({ show: true, message: t('requests.cancelSuccess'), type: 'success' });
        fetchRequests();
      }
    } catch {
      setToast({ show: true, message: t('requests.cancelFailed'), type: 'error' });
    }
  };
  const handleRevoke = async () => {
    if (!revokeModal.id) return;
    const requestId = revokeModal.id;
    const reason = revokeModal.reason || '';
    setRevokeModal({ show: false, id: null, reason: '' });
    try {
      const res = await api.post(`/access-requests/${requestId}/revoke`, { reason });
      if (res.data.success) {
        setToast({ show: true, message: t('requests.revokeSuccess') || 'Đã thu hồi quyền truy cập', type: 'success' });
        fetchRequests();
      }
    } catch (err) {
      setToast({ show: true, message: err.response?.data?.message || t('requests.revokeFailed') || 'Không thể thu hồi quyền', type: 'error' });
    }
  };

  const toggleGrant = (id, key) => {
    setGrantSel((prev) => {
      const cur = new Set(prev[id] || []);
      if (cur.has(key)) cur.delete(key); else cur.add(key);
      return { ...prev, [id]: Array.from(cur) };
    });
  };

  const locale = language === 'vi' ? 'vi-VN' : language === 'zh' ? 'zh-CN' : language === 'ko' ? 'ko-KR' : 'en-US';

  

  const toggleSelect = (id) => setSelectedIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  const toggleSelectAll = (ids) => setSelectedIds((prev) => (prev.length === ids.length ? [] : ids));

  const bulkReview = async (status) => {
    if (!selectedIds.length) return;
    const confirmMsg = status === 'approved'
      ? `Duyệt ${selectedIds.length} yêu cầu với thời hạn ${durationHours} giờ?`
      : `Từ chối ${selectedIds.length} yêu cầu?`;
    if (!window.confirm(confirmMsg)) return;
    try {
      const res = await api.post('/access-requests/bulk-review', {
        ids: selectedIds, status, durationHours,
      });
      addToast({
        type: 'success',
        title: status === 'approved' ? t('requestsX.bulkApprovedTitle') : t('requestsX.bulkRejectedTitle'),
        message: res.data.message || `Đã xử lý ${res.data.processed?.length || 0} yêu cầu`,
      });
      setSelectedIds([]);
      fetchRequests();
    } catch (err) {
      addToast({ type: 'error', title: t('requestsX.errorTitle'), message: err.response?.data?.message || t('toast.bulkFailed') });
    }
  };

  const getStatusBadge = (status, expiresAt) => {
    switch (status) {
      case 'pending':
        return <Badge bg="warning-subtle" className="text-warning border">{t('accounts.pendingApproval')}</Badge>;
      case 'approved': {
        const expired = expiresAt && new Date(expiresAt) < new Date();
        return expired
          ? <Badge bg="secondary-subtle" className="text-secondary border">{t('common.expired')}</Badge>
          : <Badge bg="success-subtle" className="text-success border">{t('accounts.approved')}</Badge>;
      }
      case 'rejected':
        return <Badge bg="danger-subtle" className="text-danger border">{t('accounts.rejected')}</Badge>;
      case 'revoked':
        return <Badge bg="danger-subtle" className="text-danger border">{t('requests.revoked') || 'Đã thu hồi'}</Badge>;
      default:
        return null;
    }
  };

  const formatExpires = (expiresAt) => {
    if (!expiresAt) return '-';
    const exp = new Date(expiresAt);
    if (exp < new Date()) return t('common.expired');
    return exp.toLocaleTimeString(locale, {
      hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit',
    });
  };

  const filtered = requests.filter((r) => {
    if (activeTab === 'pending') return r.status === 'pending';
    if (activeTab === 'approved') return r.status === 'approved' && new Date(r.expiresAt) > new Date();
    return r.status === 'rejected'
      || r.status === 'revoked'
      || (r.status === 'approved' && new Date(r.expiresAt) < new Date());
  });

  if (loading) return <LoadingSpinner fullScreen />;

  return (
    <AppLayout>
      <ToastNotification
        show={toast.show}
        onClose={() => setToast({ ...toast, show: false })}
        message={toast.message}
        type={toast.type}
      />

      <Container fluid className="px-0">
        <div className="mb-4">
          <div className="d-flex align-items-center gap-2 mb-1">
            <h2 className="h4 fw-extrabold mb-0" style={{ fontFamily: 'var(--font-heading)' }}>
              {t('requests.title')}
            </h2>
            <LivePill variant="amber" />
          </div>
          <p className="text-secondary small mb-0">{t('requests.subtitle')}</p>
        </div>

        <div className="glass-panel border-0 shadow-sm p-4 overflow-hidden custom-card">
          <div className="d-flex align-items-center justify-content-between mb-4 flex-wrap gap-3">
            <div className="d-flex align-items-center gap-2">
              <FiLock className="text-primary fs-5" />
              <h5 className="h6 fw-bold mb-0" style={{ fontFamily: 'var(--font-heading)' }}>
                {t('requests.heading')}
              </h5>
            </div>

            {isAdmin && activeTab === 'pending' && (
              <div className="d-flex align-items-center gap-2">
                <span className="small text-secondary fw-semibold">{t('requests.duration')}:</span>
                <Form.Select
                  size="sm"
                  value={durationHours}
                  onChange={(e) => setDurationHours(parseInt(e.target.value))}
                  style={{ width: '180px' }}
                >
                  <option value={1}>{t('requests.hour')}</option>
                  {[2, 4, 8, 24].map((n) => (
                    <option key={n} value={n}>{t('requests.hours', { n })}</option>
                  ))}
                  <option value={72}>3 ngày</option>
                  <option value={168}>1 tuần</option>
                  <option value={720}>1 tháng</option>
                </Form.Select>
                {selectedIds.length > 0 && (
                  <>
                    <Button variant="success" size="sm" onClick={() => bulkReview('approved')}>
                      Duyệt {selectedIds.length}
                    </Button>
                    <Button variant="outline-danger" size="sm" onClick={() => bulkReview('rejected')}>
                      Từ chối {selectedIds.length}
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>

          <Tabs activeKey={activeTab} onSelect={(k) => setActiveTab(k)} className="mb-3">
            <Tab eventKey="pending" title={t('requests.tabs.pending')} />
            <Tab eventKey="approved" title={t('requests.tabs.approved')} />
            <Tab eventKey="history" title={t('requests.tabs.history')} />
            {isAdmin && <Tab eventKey="moderators" title="Quản trị viên" />}
          </Tabs>

          {activeTab === 'moderators' && isAdmin && (
            <ModeratorsPanel onToast={(m, type) => setToast({ show: true, message: m, type })} />
          )}


          {activeTab !== 'moderators' && (<div className="table-responsive">
            <Table hover className="custom-table mb-0 align-middle">
              <thead>
                <tr>
                  {isAdmin && activeTab === 'pending' && (
                    <th style={{ width: 40 }}>
                      <Form.Check
                        checked={selectedIds.length > 0 && selectedIds.length === filtered.length}
                        onChange={() => toggleSelectAll(filtered.map((r) => r._id))}
                      />
                    </th>
                  )}
                  {isAdmin && <th>{t('requests.requester')}</th>}
                  <th>{t('requests.service')}</th>
                  <th>{t('requests.account')}</th>
                  <th>{t('requests.field')}</th>
                  <th>{t('requests.reason')}</th>
                  <th>{t('requests.status')}</th>
                  {activeTab === 'approved' && <th>{t('requests.expiresAt')}</th>}
                  <th className="text-end">{t('requests.action')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={isAdmin ? 8 : 7} className="text-center py-5 text-secondary">
                      {t('requests.noRequests')}
                    </td>
                  </tr>
                ) : (
                  filtered.map((r) => (
                    <tr key={r._id}>
                      {isAdmin && (
                        <td>
                          <div className={`fw-semibold ${r.requesterId?.role === 'admin' ? 'author-name--admin' : ''}`}>{r.requesterId?.displayName}</div>
                          <div className="text-muted small" style={{ fontSize: '0.75rem' }}>{r.requesterId?.email}</div>
                        </td>
                      )}
                      <td>
                        <Badge
                          style={{ backgroundColor: `${r.serviceId?.color || '#6c63ff'}22`, color: r.serviceId?.color || '#6c63ff' }}
                          className="border px-3 py-2 rounded-pill"
                        >
                          {r.serviceId?.name}
                        </Badge>
                      </td>
                      <td className="fw-semibold small">{r.accountId?.label}</td>
                      <td>
                        <Badge bg="light" className="text-secondary border">
                          {permissionLabel(r.fieldKey)}
                        </Badge>
                        {r.status === 'approved' && r.grantedFields?.length > 0 && (
                          <div className="d-flex flex-wrap gap-1 mt-1">
                            {r.grantedFields.map((g) => (
                              <Badge key={g} bg="success-subtle" className="text-success border" style={{ fontSize: '0.68rem' }}>
                                {permissionLabel(g)}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="text-secondary small text-truncate" style={{ maxWidth: '200px' }} title={r.reason}>
                        {r.reason}
                      </td>
                      <td>{getStatusBadge(r.status, r.expiresAt)}</td>
                      {activeTab === 'approved' && (
                        <td className="text-secondary small">
                          <span className="d-inline-flex align-items-center gap-1">
                            <FiClock /> {formatExpires(r.expiresAt)}
                          </span>
                        </td>
                      )}
                      <td className="text-end">
                        {isAdmin && r.status === 'pending' ? (
                          <div className="d-flex flex-column gap-2 align-items-end">
                            <div className="d-flex flex-wrap gap-2 justify-content-end">
                              {PERMISSION_CATEGORIES.map((c) => (
                                <Form.Check
                                  key={c.key}
                                  type="checkbox"
                                  id={`grant-${r._id}-${c.key}`}
                                  label={c.label}
                                  className="small"
                                  checked={(grantSel[r._id] || []).includes(c.key)}
                                  onChange={() => toggleGrant(r._id, c.key)}
                                />
                              ))}
                            </div>
                            <div className="d-flex gap-2 justify-content-end">
                            <Button
                              variant="success"
                              size="sm"
                              disabled={(grantSel[r._id] || []).length === 0}
                              onClick={() => handleReview(r._id, 'approved')}
                              className="d-flex align-items-center gap-1"
                            >
                              <FiCheck /> {t('requests.approveBtn')}
                            </Button>
                            <Button
                              variant="outline-danger"
                              size="sm"
                              onClick={() => handleReview(r._id, 'rejected')}
                              className="d-flex align-items-center gap-1"
                            >
                              <FiX /> {t('requests.rejectBtn')}
                            </Button>
                            </div>
                          </div>
                        ) : !isAdmin && r.status === 'pending' ? (
                          <Button
                            variant="outline-danger"
                            size="sm"
                            onClick={() => setCancelModal({ show: true, id: r._id })}
                            className="d-flex align-items-center gap-1"
                          >
                            <FiTrash2 /> {t('requests.cancelBtn')}
                          </Button>
                        ) : isAdmin && r.status === 'approved' && new Date(r.expiresAt) > new Date() ? (
                          <Button
                            variant="outline-danger"
                            size="sm"
                            onClick={() => setRevokeModal({ show: true, id: r._id, reason: '' })}
                            className="d-flex align-items-center gap-1"
                            title={t('requests.revokeTitle') || 'Thu hồi quyền đã cấp'}
                          >
                            <FiX /> {t('requests.revokeBtn') || 'Thu hồi'}
                          </Button>
                        ) : (
                          <span className="text-muted small">-</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
          </div>)}
        </div>
      </Container>

      <ConfirmModal
        show={cancelModal.show}
        onHide={() => setCancelModal({ show: false, id: null })}
        onConfirm={handleCancel}
        title={t('requests.cancelConfirmTitle')}
        message={t('requests.cancelConfirmMsg')}
      />

      <Modal
        show={revokeModal.show}
        onHide={() => setRevokeModal({ show: false, id: null, reason: '' })}
        animation={false}
        onExited={sweepModalArtifacts}
        centered
        className="glass-panel"
        contentClassName="bg-transparent border-0"
      >
        <div className="custom-card p-4">
          <Modal.Header closeButton className="border-0 pb-0">
            <Modal.Title className="h5" style={{ fontFamily: 'var(--font-heading)' }}>
              {t('requests.revokeConfirmTitle') || 'Thu hồi quyền truy cập?'}
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="py-3">
            <p className="text-secondary mb-3">
              {t('requests.revokeConfirmMsg') || 'Người dùng sẽ mất quyền xem thông tin đã được cấp ngay lập tức.'}
            </p>
            <Form.Group>
              <Form.Label className="small fw-semibold">
                {t('requests.revokeReasonLabel') || 'Lý do thu hồi (không bắt buộc)'}
              </Form.Label>
              <Form.Control
                as="textarea"
                rows={2}
                value={revokeModal.reason}
                onChange={(e) => setRevokeModal((s) => ({ ...s, reason: e.target.value }))}
                placeholder={t('requests.revokeReasonPlaceholder') || 'VD: Đã đổi mật khẩu, không còn cần thiết...'}
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer className="border-0 pt-0">
            <Button variant="light" onClick={() => setRevokeModal({ show: false, id: null, reason: '' })} className="px-4 py-2 border">
              {t('common.cancel')}
            </Button>
            <Button variant="danger" onClick={handleRevoke} className="px-4 py-2">
              {t('requests.revokeBtn') || 'Thu hồi'}
            </Button>
          </Modal.Footer>
        </div>
      </Modal>
    </AppLayout>
  );
};

export default AccessRequestsPage;

// ==============================================================
// ModeratorsPanel — quản lý vai trò Quản trị viên (moderator) và
// phạm vi (scopes) các danh mục dịch vụ được xem-all.
// Bỏ chọn tất cả rồi Lưu = thu hồi phạm vi. Chuyển role về "user"
// bằng nút bên dưới sẽ tự động xoá scope ở BE.
// ==============================================================
const ModeratorsPanel = ({ onToast }) => {
  const [users, setUsers] = React.useState([]);
  const [services, setServices] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [dirty, setDirty] = React.useState({}); // { [userId]: string[] }

  const load = async () => {
    setLoading(true);
    try {
      const [uRes, sRes] = await Promise.all([api.get('/users'), api.get('/services')]);
      setUsers((uRes.data.users || []).filter((u) => u.role === 'moderator' || u.role === 'user'));
      setServices(sRes.data.services || []);
    } catch {
      onToast?.('Không tải được dữ liệu', 'error');
    } finally { setLoading(false); }
  };
  React.useEffect(() => { load(); }, []);

  const currentScopes = (u) => dirty[u._id] ?? (u.moderatorScopes || []).map(String);
  const toggle = (u, svcId) => {
    const cur = new Set(currentScopes(u));
    if (cur.has(svcId)) cur.delete(svcId); else cur.add(svcId);
    setDirty((p) => ({ ...p, [u._id]: Array.from(cur) }));
  };
  const save = async (u) => {
    try {
      const res = await api.put(`/users/${u._id}`, {
        role: 'moderator',
        moderatorScopes: currentScopes(u),
      });
      if (res.data.success) { onToast?.('Đã lưu phạm vi', 'success'); setDirty((p) => { const n = { ...p }; delete n[u._id]; return n; }); load(); }
    } catch (err) { onToast?.(err.response?.data?.message || 'Lưu thất bại', 'error'); }
  };
  const changeRole = async (u, role) => {
    try {
      const res = await api.put(`/users/${u._id}`, { role });
      if (res.data.success) { onToast?.('Đã đổi vai trò', 'success'); load(); }
    } catch (err) { onToast?.(err.response?.data?.message || 'Đổi vai trò thất bại', 'error'); }
  };

  if (loading) return <div className="text-center py-4 text-secondary small">Đang tải...</div>;
  const moderators = users.filter((u) => u.role === 'moderator');
  const candidates = users.filter((u) => u.role === 'user');

  return (
    <div className="d-flex flex-column gap-4">
      <div>
        <h6 className="mb-3">Quản trị viên hiện tại ({moderators.length})</h6>
        {moderators.length === 0 ? (
          <div className="text-secondary small">Chưa có quản trị viên nào. Chọn từ danh sách bên dưới để cấp quyền.</div>
        ) : (
          <div className="d-flex flex-column gap-3">
            {moderators.map((u) => (
              <div key={u._id} className="border rounded p-3">
                <div className="d-flex align-items-center justify-content-between mb-2 flex-wrap gap-2">
                  <div className="d-flex align-items-center gap-2">
                    <Badge bg="warning">Quản trị viên</Badge>
                    <strong>{u.displayName}</strong>
                    <span className="text-secondary small">{u.email}</span>
                  </div>
                  <div className="d-flex gap-2">
                    <Button size="sm" variant="primary" onClick={() => save(u)} disabled={!dirty[u._id]}>Lưu phạm vi</Button>
                    <Button size="sm" variant="outline-danger" onClick={() => changeRole(u, 'user')}>Thu hồi vai trò</Button>
                  </div>
                </div>
                <div className="small text-secondary mb-2">Danh mục được xem-all (bỏ qua khoá):</div>
                <div className="d-flex flex-wrap gap-3">
                  {services.length === 0 ? <span className="small text-secondary">Chưa có dịch vụ</span> : services.map((svc) => (
                    <Form.Check
                      key={svc._id}
                      type="checkbox"
                      id={`mod-${u._id}-${svc._id}`}
                      label={svc.name + (svc.isLocked ? ' 🔒' : '')}
                      checked={currentScopes(u).includes(String(svc._id))}
                      onChange={() => toggle(u, String(svc._id))}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Đã bỏ khối "Cấp vai trò Quản trị viên" theo yêu cầu — dùng trang Người dùng để đổi vai trò. */}
    </div>
  );
};
