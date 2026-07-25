import React, { useState, useEffect, useMemo } from 'react';
import { Container, Table, Badge, Button, Dropdown, ButtonGroup, Form, Row, Col, InputGroup, Modal } from 'react-bootstrap';
import { FiUsers, FiCheckCircle, FiXCircle, FiFolder, FiSearch, FiCalendar, FiActivity, FiShield, FiChevronLeft, FiChevronRight, FiChevronsLeft, FiChevronsRight, FiLock } from 'react-icons/fi';
import AppLayout from '../components/layout/AppLayout';
import ToastNotification from '../components/common/ToastNotification';
import ConfirmModal from '../components/common/ConfirmModal';
import LoadingSpinner from '../components/common/LoadingSpinner';
import LivePill from '../components/common/LivePill';
import UserActivityModal from '../components/users/UserActivityModal';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import { downloadCsv } from '../utils/exportCsv';
import { FiDownload } from 'react-icons/fi';

const UsersPage = () => {
  const { t, language } = useLanguage();
  const { isAdmin, user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [userToDelete, setUserToDelete] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateField, setDateField] = useState('createdAt');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortBy, setSortBy] = useState('createdAt_desc');

  // Activity modal (chỉ admin dùng)
  const [activityUser, setActivityUser] = useState(null);

  // Modal quản lý phạm vi (scopes) cho moderator
  const [scopeModal, setScopeModal] = useState({ show: false, user: null, selected: [] });
  const [servicesForScope, setServicesForScope] = useState([]);

  // Pagination — mặc định min = 10
  const PAGE_SIZES = [10, 25, 50, 100];
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal nhập lí do khóa tài khoản
  const [lockModal, setLockModal] = useState({ show: false, user: null, reason: '' });

  const fetchUsers = async () => {
    try {
      const res = await api.get('/users');
      if (res.data.success) setUsers(res.data.users);
    } catch {
      setToast({ show: true, message: t('users.loadFailed'), type: 'error' });
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { fetchUsers(); }, []);

  const handleUpdateRole = async (id, role) => {
    try {
      const res = await api.put(`/users/${id}`, { role });
      if (res.data.success) { setToast({ show: true, message: res.data.message, type: 'success' }); fetchUsers(); }
    } catch (err) { setToast({ show: true, message: err.response?.data?.message || t('users.roleFailed'), type: 'error' }); }
  };
  const handleToggleStatus = async (id, current, reason = '') => {
    try {
      const body = { isActive: !current };
      if (current) body.lockReason = reason || 'Vi phạm điều khoản sử dụng';
      const res = await api.put(`/users/${id}`, body);
      if (res.data.success) { setToast({ show: true, message: res.data.message, type: 'success' }); fetchUsers(); }
    } catch (err) { setToast({ show: true, message: err.response?.data?.message || t('users.statusFailed'), type: 'error' }); }
  };
  const openLockModal = (u) => {
    if (u.isActive) {
      setLockModal({ show: true, user: u, reason: '' });
    } else {
      handleToggleStatus(u._id, u.isActive);
    }
  };
  const confirmLock = () => {
    if (!lockModal.user) return;
    handleToggleStatus(lockModal.user._id, true, lockModal.reason);
    setLockModal({ show: false, user: null, reason: '' });
  };
  const handleToggleProjects = async (u) => {
    const next = !u?.permissions?.canUseProjects;
    try {
      const res = await api.put(`/users/${u._id}`, { permissions: { canUseProjects: next } });
      if (res.data.success) { setToast({ show: true, message: next ? t('toast.grantedProjects') : t('toast.revokedProjects'), type: 'success' }); fetchUsers(); }
    } catch (err) { setToast({ show: true, message: err.response?.data?.message || t('toast.permsUpdateFailed'), type: 'error' }); }
  };
  const handleDeleteUser = async () => {
    if (!userToDelete) return;
    const deleteId = userToDelete;
    setShowDeleteConfirm(false);
    try {
      const res = await api.delete(`/users/${deleteId}`);
      if (res.data.success) {
        setToast({ show: true, message: res.data.message, type: 'success' });
        setUserToDelete(null); fetchUsers();
      }
    } catch (err) { setShowDeleteConfirm(false); setUserToDelete(null); setToast({ show: true, message: err.response?.data?.message || t('users.deleteFailed'), type: 'error' }); }
  };
  const openDeleteConfirm = (id) => { setUserToDelete(id); setShowDeleteConfirm(true); };

  // Mở modal cấp phạm vi xem-all cho moderator.
  const openScopeModal = async (u) => {
    try {
      const res = await api.get('/services');
      const list = res.data?.services || [];
      setServicesForScope(list);
      setScopeModal({ show: true, user: u, selected: (u.moderatorScopes || []).map(String) });
    } catch {
      setToast({ show: true, message: 'Không tải được danh sách dịch vụ', type: 'error' });
    }
  };
  const toggleScope = (svcId) => {
    setScopeModal((prev) => {
      const has = prev.selected.includes(svcId);
      return { ...prev, selected: has ? prev.selected.filter((x) => x !== svcId) : [...prev.selected, svcId] };
    });
  };
  const saveScopes = async () => {
    if (!scopeModal.user) return;
    try {
      const res = await api.put(`/users/${scopeModal.user._id}`, {
        role: 'moderator',
        moderatorScopes: scopeModal.selected,
      });
      if (res.data.success) {
        setToast({ show: true, message: 'Đã cập nhật phạm vi quản trị', type: 'success' });
        setScopeModal({ show: false, user: null, selected: [] });
        fetchUsers();
      }
    } catch (err) {
      setToast({ show: true, message: err.response?.data?.message || 'Cập nhật thất bại', type: 'error' });
    }
  };


  const locale = language === 'vi' ? 'vi-VN' : language === 'zh' ? 'zh-CN' : language === 'ko' ? 'ko-KR' : 'en-US';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const from = fromDate ? new Date(fromDate + 'T00:00:00').getTime() : null;
    const to = toDate ? new Date(toDate + 'T23:59:59.999').getTime() : null;
    let arr = users.filter((u) => {
      if (
        q &&
        !(
          u.displayName?.toLowerCase().includes(q) ||
          u.email?.toLowerCase().includes(q) ||
          String(u._id || '').toLowerCase().includes(q) ||
          String(u.id || '').toLowerCase().includes(q)
        )
      ) return false;
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && !u.isActive) return false;
      if (statusFilter === 'blocked' && u.isActive) return false;
      const t = u[dateField] ? new Date(u[dateField]).getTime() : null;
      if (from && (!t || t < from)) return false;
      if (to && (!t || t > to)) return false;
      return true;
    });
    const [key, dir] = sortBy.split('_');
    arr = [...arr].sort((a, b) => {
      const av = a[key] ? new Date(a[key]).getTime() : (key === 'displayName' ? (a.displayName || '') : 0);
      const bv = b[key] ? new Date(b[key]).getTime() : (key === 'displayName' ? (b.displayName || '') : 0);
      if (key === 'displayName') return dir === 'asc' ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
      return dir === 'asc' ? av - bv : bv - av;
    });
    return arr;
  }, [users, search, roleFilter, statusFilter, dateField, fromDate, toDate, sortBy]);

  // Reset về trang 1 khi filter đổi
  useEffect(() => { setPage(1); }, [search, roleFilter, statusFilter, dateField, fromDate, toDate, sortBy, pageSize]);

  const totalRows = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = totalRows === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(safePage * pageSize, totalRows);
  const paged = filtered.slice((safePage - 1) * pageSize, (safePage - 1) * pageSize + pageSize);

  const clearFilters = () => {
    setSearch(''); setRoleFilter('all'); setStatusFilter('all');
    setFromDate(''); setToDate(''); setDateField('createdAt'); setSortBy('createdAt_desc');
  };

  if (loading) return <LoadingSpinner fullScreen />;

  return (
    <AppLayout>
      <ToastNotification show={toast.show} onClose={() => setToast({ ...toast, show: false })} message={toast.message} type={toast.type} />

      <Container fluid className="px-0">
        <div className="mb-4">
          <div className="d-flex align-items-center gap-2 mb-1">
            <h2 className="h4 fw-extrabold mb-0" style={{ fontFamily: 'var(--font-heading)' }}>{t('users.title')}</h2>
            <LivePill />
          </div>
          <p className="text-secondary small mb-0">{t('users.subtitle')}</p>
        </div>

        <div className="glass-panel border-0 shadow-sm p-4 overflow-hidden custom-card">
          <div className="d-flex align-items-center gap-2 mb-3">
            <FiUsers className="text-primary fs-5" />
            <h5 className="h6 fw-bold mb-0" style={{ fontFamily: 'var(--font-heading)' }}>{t('users.heading')}</h5>
            <Badge bg="light" text="dark" className="ms-2">{filtered.length}/{users.length}</Badge>
          </div>

          {/* Filter bar */}
          <Row className="g-2 mb-3">
            <Col md={4}>
              <InputGroup size="sm">
                <InputGroup.Text><FiSearch /></InputGroup.Text>
                <Form.Control placeholder="Tìm theo tên, email hoặc ID..." value={search} onChange={(e) => setSearch(e.target.value)} />
              </InputGroup>
            </Col>
            <Col md={2}>
              <Form.Select size="sm" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
                <option value="all">Tất cả vai trò</option>
                <option value="admin">Admin</option>
                <option value="moderator">Quản trị viên</option>
                <option value="user">User</option>
              </Form.Select>
            </Col>
            <Col md={2}>
              <Form.Select size="sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">Tất cả trạng thái</option>
                <option value="active">Đang hoạt động</option>
                <option value="blocked">Bị khóa</option>
              </Form.Select>
            </Col>
            <Col md={2}>
              <Form.Select size="sm" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="createdAt_desc">Mới tạo trước</option>
                <option value="createdAt_asc">Cũ tạo trước</option>
                <option value="lastLogin_desc">Đăng nhập gần đây</option>
                <option value="displayName_asc">Tên A → Z</option>
                <option value="displayName_desc">Tên Z → A</option>
              </Form.Select>
            </Col>
            <Col md={2}>
              <div className="d-flex gap-2">
                <Button variant="outline-secondary" size="sm" onClick={clearFilters} className="flex-fill">Xóa lọc</Button>
                <Button variant="outline-primary" size="sm" onClick={() => downloadCsv(`users-${new Date().toISOString().slice(0,10)}`, filtered, [
                  { key: '_id', label: 'UID' },
                  { key: 'email', label: 'Email' },
                  { key: 'displayName', label: t('cols.displayName') },
                  { key: 'role', label: t('cols.role') },
                  { key: 'isActive', label: t('cols.active'), value: (r) => r.isActive ? t('cols.yes') : t('cols.no') },
                  { key: 'createdAt', label: t('cols.createdAt'), value: (r) => r.createdAt ? new Date(r.createdAt).toLocaleString('vi-VN') : '' },
                  { key: 'lastLogin', label: t('cols.lastLogin'), value: (r) => r.lastLogin ? new Date(r.lastLogin).toLocaleString('vi-VN') : '' },
                ])}><FiDownload /></Button>
              </div>
            </Col>
            <Col md={3}>
              <InputGroup size="sm">
                <InputGroup.Text><FiCalendar /></InputGroup.Text>
                <Form.Select value={dateField} onChange={(e) => setDateField(e.target.value)}>
                  <option value="createdAt">Ngày tạo</option>
                  <option value="lastLogin">Lần đăng nhập cuối</option>
                </Form.Select>
              </InputGroup>
            </Col>
            <Col md={3}><Form.Control size="sm" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} placeholder="Từ ngày" /></Col>
            <Col md={3}><Form.Control size="sm" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} placeholder="Đến ngày" /></Col>
          </Row>

          <div className="table-responsive">
            <Table hover className="custom-table mb-0 align-middle">
              <thead>
                <tr>
                  <th>{t('users.member')}</th>
                  <th>UID</th>
                  <th>{t('users.email')}</th>
                  <th>{t('users.role')}</th>
                  <th>{t('users.status')}</th>
                  {isAdmin && <th><span className="d-inline-flex align-items-center gap-1"><FiFolder /> Projects</span></th>}
                  <th>{t('users.lastLogin')}</th>
                  {isAdmin && <th className="text-end">{t('users.actions')}</th>}
                </tr>
              </thead>
              <tbody>
                {paged.length === 0 ? (
                  <tr><td colSpan={isAdmin ? 8 : 6} className="text-center py-4 text-secondary">Không có người dùng phù hợp</td></tr>
                ) : paged.map((u) => {
                  const roleLabel = u.role === 'admin' ? t('common.admin')
                    : u.role === 'moderator' ? 'Quản trị viên'
                    : t('common.vipUser');
                  const roleBg = u.role === 'admin' ? 'primary' : u.role === 'moderator' ? 'warning' : 'secondary';
                  const isHidden = !!u.__hidden; // tài khoản admin bị mask 100% với non-admin
                  const uidDisplay = isAdmin ? String(u._id || '').slice(-10) : (u.__masked ? (u.publicId || '••••••••') : String(u._id || '').slice(-10));
                  const rowClickable = isAdmin && !isHidden;
                  return (
                    <tr key={u._id} className={rowClickable ? 'users-row-clickable' : ''} onClick={() => rowClickable && setActivityUser(u)}>
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          {u.avatar && !isHidden ? (
                            <img src={u.avatar} alt={u.displayName} className="rounded-circle border" style={{ width: '32px', height: '32px', objectFit: 'cover' }} />
                          ) : (
                            <div className="rounded-circle bg-primary-subtle text-primary fw-bold d-flex align-items-center justify-content-center border" style={{ width: '32px', height: '32px', fontSize: '0.85rem' }}>
                              {isHidden ? '•' : u.displayName?.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <span className={`fw-semibold ${u.role === 'admin' ? 'author-name--admin' : ''}`}>{u.displayName}</span>
                        </div>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <code
                          className="small text-secondary"
                          title={isAdmin ? u._id : undefined}
                          style={{ cursor: isAdmin ? 'pointer' : 'default' }}
                          onClick={() => {
                            if (!isAdmin) return;
                            try {
                              navigator.clipboard?.writeText(String(u._id || ''));
                              setToast({ show: true, message: 'Đã copy UID', type: 'success' });
                            } catch { /* ignore */ }
                          }}
                        >
                          {uidDisplay}
                        </code>
                      </td>
                      <td className="text-secondary small">{u.email}</td>
                      <td>
                        <Badge bg={roleBg}>{roleLabel}</Badge>
                      </td>
                      <td>
                        {u.isActive ? (
                          <span className="text-success small d-flex align-items-center gap-1"><FiCheckCircle /> {t('common.active')}</span>
                        ) : (
                          <span className="text-danger small d-flex align-items-center gap-1"><FiXCircle /> {t('common.blocked')}</span>
                        )}
                      </td>
                      {isAdmin && (
                        <td onClick={(e) => e.stopPropagation()}>
                          {u.role === 'admin' ? (
                            <Badge bg="primary-subtle" text="primary" className="border">Mặc định (admin)</Badge>
                          ) : (
                            <Form.Check
                              type="switch"
                              id={`proj-${u._id}`}
                              checked={!!u?.permissions?.canUseProjects}
                              onChange={() => handleToggleProjects(u)}
                              label={u?.permissions?.canUseProjects ? t('cols.enabled') : t('cols.disabled')}
                            />
                          )}
                        </td>
                      )}
                      <td className="text-secondary small">{u.lastLogin ? new Date(u.lastLogin).toLocaleString(locale) : t('users.neverLoggedIn')}</td>
                      {isAdmin && (
                        <td className="text-end" onClick={(e) => e.stopPropagation()}>
                          <Button variant="outline-primary" size="sm" className="me-2 d-inline-flex align-items-center gap-1" onClick={() => setActivityUser(u)}>
                            <FiActivity /> Hoạt động
                          </Button>
                          <Dropdown as={ButtonGroup}>
                            <Button
                              variant="light"
                              size="sm"
                              className="border"
                              onClick={() => openLockModal(u)}
                              disabled={u.role === 'admin'}
                              title={u.role === 'admin' ? 'Không thể khoá tài khoản quản trị viên' : ''}
                            >
                              {u.isActive ? t('common.lock') : t('common.unlock')}
                            </Button>
                            <Dropdown.Toggle split variant="light" className="border-start-0 border" />
                            <Dropdown.Menu>
                              <Dropdown.Item onClick={() => handleUpdateRole(u._id, 'admin')} disabled={u.role === 'admin'}>{t('users.setAdmin')}</Dropdown.Item>
                              <Dropdown.Item onClick={() => handleUpdateRole(u._id, 'moderator')} disabled={u.role === 'moderator' || u.role === 'admin'}>
                                <FiShield className="me-1" /> Đặt làm Quản trị viên
                              </Dropdown.Item>
                              <Dropdown.Item onClick={() => handleUpdateRole(u._id, 'user')} disabled={u.role === 'user' || u.role === 'admin'}>{t('users.setUser')}</Dropdown.Item>
                              <Dropdown.Divider />
                              <Dropdown.Item onClick={() => openScopeModal(u)} disabled={u.role !== 'moderator'}>
                                Quản lý phạm vi xem-all
                              </Dropdown.Item>
                              <Dropdown.Divider />
                              <Dropdown.Item onClick={() => openDeleteConfirm(u._id)} className="text-danger" disabled={u.role === 'admin'}>{t('users.deleteUser')}</Dropdown.Item>
                            </Dropdown.Menu>
                          </Dropdown>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>

          {/* Pagination — mặc định mỗi trang = 10 (min) */}
          <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 pt-3 mt-2 border-top">
            <div className="small text-muted d-flex align-items-center gap-2">
              <span>Hiển thị <b>{startIdx}</b>–<b>{endIdx}</b> / <b>{totalRows}</b></span>
              <span className="text-muted">·</span>
              <span className="d-inline-flex align-items-center gap-1">
                Mỗi trang:
                <Form.Select size="sm" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} style={{ width: 'auto' }}>
                  {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
                </Form.Select>
              </span>
            </div>
            <div className="d-flex align-items-center gap-2">
              <Button size="sm" variant="outline-secondary" disabled={safePage <= 1} onClick={() => setPage(1)}><FiChevronsLeft /></Button>
              <Button size="sm" variant="outline-secondary" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}><FiChevronLeft /></Button>
              <span className="small">{safePage} / {totalPages}</span>
              <Button size="sm" variant="outline-secondary" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}><FiChevronRight /></Button>
              <Button size="sm" variant="outline-secondary" disabled={safePage >= totalPages} onClick={() => setPage(totalPages)}><FiChevronsRight /></Button>
            </div>
          </div>
        </div>
      </Container>


      <ConfirmModal
        show={showDeleteConfirm}
        onHide={() => setShowDeleteConfirm(false)}
        onConfirm={handleDeleteUser}
        title={t('users.deleteConfirmTitle')}
        message={t('users.deleteConfirmMsg')}
      />

      <UserActivityModal
        show={!!activityUser}
        user={activityUser}
        onHide={() => setActivityUser(null)}
      />

      {/* Modal cấp phạm vi xem-all cho Quản trị viên (moderator).
          Thu hồi (bỏ chọn tất cả) sẽ giữ role nhưng không còn quyền xem all.
          Hạ role về user ở dropdown sẽ tự động xoá scope (BE xử lý). */}
      <Modal show={scopeModal.show} onHide={() => setScopeModal({ show: false, user: null, selected: [] })} centered>
        <Modal.Header closeButton>
          <Modal.Title className="h6">
            <FiShield className="me-2 text-warning" />
            Phạm vi xem-all: {scopeModal.user?.displayName}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className="small text-secondary mb-3">
            Chọn các danh mục dịch vụ mà Quản trị viên này được phép xem toàn bộ dữ liệu (bỏ qua khoá <code>isLocked</code>).
          </p>
          {servicesForScope.length === 0 ? (
            <div className="text-center text-secondary small py-3">Chưa có dịch vụ nào.</div>
          ) : (
            <div className="d-flex flex-column gap-2" style={{ maxHeight: 320, overflowY: 'auto' }}>
              {servicesForScope.map((svc) => (
                <Form.Check
                  key={svc._id}
                  type="checkbox"
                  id={`scope-${svc._id}`}
                  label={
                    <span>
                      <strong>{svc.name}</strong>
                      {svc.isLocked && <Badge bg="danger-subtle" text="danger" className="ms-2 border">Đang khoá</Badge>}
                    </span>
                  }
                  checked={scopeModal.selected.includes(String(svc._id))}
                  onChange={() => toggleScope(String(svc._id))}
                />
              ))}
            </div>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" size="sm" onClick={() => setScopeModal((p) => ({ ...p, selected: [] }))}>
            Thu hồi toàn bộ
          </Button>
          <Button variant="primary" size="sm" onClick={saveScopes}>Lưu phạm vi</Button>
        </Modal.Footer>
      </Modal>

      {/* Modal nhập lí do khóa tài khoản */}
      <Modal show={lockModal.show} onHide={() => setLockModal({ show: false, user: null, reason: '' })} centered>
        <Modal.Header closeButton>
          <Modal.Title className="h6 d-flex align-items-center gap-2">
            <FiLock className="text-danger" /> Khóa tài khoản: {lockModal.user?.displayName}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className="small text-secondary mb-2">
            Lí do sẽ được hiển thị cho người dùng khi họ đăng nhập. Vui lòng ghi rõ ràng.
          </p>
          <Form.Control
            as="textarea"
            rows={3}
            value={lockModal.reason}
            placeholder="VD: Vi phạm điều khoản cộng đồng, spam nội dung..."
            onChange={(e) => setLockModal((p) => ({ ...p, reason: e.target.value }))}
            maxLength={500}
            autoFocus
          />
          <div className="text-end small text-muted mt-1">{lockModal.reason.length}/500</div>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" size="sm" onClick={() => setLockModal({ show: false, user: null, reason: '' })}>Hủy</Button>
          <Button variant="danger" size="sm" onClick={confirmLock}>
            <FiLock className="me-1" /> Khóa tài khoản
          </Button>
        </Modal.Footer>
      </Modal>
    </AppLayout>

  );
};

export default UsersPage;
