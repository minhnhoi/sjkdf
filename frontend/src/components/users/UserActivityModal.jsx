import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Modal, Form, Badge, Spinner, Button } from 'react-bootstrap';
import {
  FiActivity, FiCalendar,
  FiChevronLeft, FiChevronRight, FiChevronsLeft, FiChevronsRight, FiX,
} from 'react-icons/fi';
import api from '../../api/axios';

const ACTION_COLOR = {
  LOGIN: 'success', LOGOUT: 'secondary',
  VIEW_CREDENTIALS: 'info', VIEW_OTP: 'info', VIEW_MAIL: 'info',
  CREATE_SERVICE: 'primary', UPDATE_SERVICE: 'primary', DELETE_SERVICE: 'danger',
  CREATE_ACCOUNT: 'primary', UPDATE_ACCOUNT: 'primary', DELETE_ACCOUNT: 'danger',
  REQUEST_ACCESS: 'warning', APPROVE_REQUEST: 'success', REJECT_REQUEST: 'danger',
  UPDATE_USER: 'primary', DELETE_USER: 'danger', CHANGE_PASSWORD: 'warning',
  CLAIM_ACCOUNT: 'primary', RELEASE_ACCOUNT: 'secondary',
};

const PAGE_SIZES = [10, 20, 50, 100];
const todayStr = () => new Date().toISOString().slice(0, 10);

const UserActivityModal = ({ show, onHide, user }) => {
  const [mode, setMode] = useState('day'); // 'day' | 'all'
  const [date, setDate] = useState(todayStr());
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10); // luôn mặc định min
  const [avatarZoom, setAvatarZoom] = useState(false);

  useEffect(() => {
    if (!show || !user) return;
    setLoading(true);
    const params = mode === 'day' ? { date } : { all: 1 };
    api.get(`/users/${user._id}/activity`, { params })
      .then((r) => setLogs(r.data.logs || []))
      .catch(() => setLogs([]))
      .finally(() => setLoading(false));
  }, [show, user, mode, date]);

  // Reset trang khi filter đổi
  useEffect(() => { setPage(1); }, [mode, date, pageSize, show]);

  // Đảm bảo overlay xem ảnh lớn được đóng khi modal ẩn / user thay đổi,
  // tránh trường hợp modal đóng nhưng overlay vẫn hiển thị fallback "?".
  useEffect(() => {
    if (!show || !user) setAvatarZoom(false);
  }, [show, user]);

  const pagedFlat = useMemo(() => {
    if (mode !== 'day') return null;
    const total = logs.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return {
      items: logs.slice(start, start + pageSize),
      total, totalPages, safePage,
      startIdx: total === 0 ? 0 : start + 1,
      endIdx: Math.min(start + pageSize, total),
    };
  }, [logs, mode, page, pageSize]);

  const groupedPaged = useMemo(() => {
    if (mode !== 'all') return null;
    const total = logs.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    const slice = logs.slice(start, start + pageSize);
    const map = new Map();
    slice.forEach((l) => {
      const d = new Date(l.createdAt).toISOString().slice(0, 10);
      if (!map.has(d)) map.set(d, []);
      map.get(d).push(l);
    });
    return {
      groups: Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0])),
      total, totalPages, safePage,
      startIdx: total === 0 ? 0 : start + 1,
      endIdx: Math.min(start + pageSize, total),
    };
  }, [logs, mode, page, pageSize]);

  const pager = mode === 'day' ? pagedFlat : groupedPaged;

  return (
    <>
      <Modal show={show} onHide={onHide} size="lg" centered>
        <Modal.Header closeButton>
          <Modal.Title className="d-flex align-items-center gap-2">
            <FiActivity /> Hoạt động của {user?.displayName}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {user && (
            <div className="d-flex align-items-center gap-3 mb-3 p-3 rounded" style={{ background: 'rgba(99,102,241,0.06)' }}>
              {user.avatar ? (
                <img
                  src={user.avatar} alt=""
                  role="button"
                  onClick={() => setAvatarZoom(true)}
                  title="Xem ảnh lớn"
                  style={{ width: 56, height: 56, borderRadius: '50%', objectFit: 'cover', cursor: 'zoom-in', boxShadow: '0 0 0 2px rgba(99,102,241,0.35)' }}
                />
              ) : (
                <div
                  className="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center fw-bold"
                  style={{ width: 56, height: 56 }}
                >
                  {user.displayName?.charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <div className="fw-bold">{user.displayName}</div>
                <div className="text-secondary small">{user.email}</div>
                <div className="mt-1">
                  <Badge bg={user.role === 'admin' ? 'primary' : 'secondary'}>{user.role}</Badge>{' '}
                  <Badge bg={user.isActive ? 'success' : 'danger'}>{user.isActive ? 'Active' : 'Locked'}</Badge>
                </div>
              </div>
            </div>
          )}

          <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
            <Form.Select value={mode} onChange={(e) => setMode(e.target.value)} style={{ maxWidth: 200 }} size="sm">
              <option value="day">Xem theo ngày</option>
              <option value="all">Xem tổng</option>
            </Form.Select>
            {mode === 'day' && (
              <Form.Control
                type="date"
                size="sm"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                style={{ maxWidth: 200 }}
              />
            )}
            <span className="ms-auto small text-secondary d-inline-flex align-items-center gap-1">
              <FiCalendar /> {logs.length} hoạt động
            </span>
          </div>

          {loading ? (
            <div className="text-center py-4"><Spinner size="sm" /> Đang tải...</div>
          ) : logs.length === 0 ? (
            <div className="text-center text-secondary py-4">Không có hoạt động</div>
          ) : mode === 'day' ? (
            <div className="activity-timeline">
              {pagedFlat.items.map((l) => (
                <div key={l._id} className="activity-item">
                  <div className="d-flex align-items-start gap-2">
                    <Badge bg={ACTION_COLOR[l.action] || 'dark'}>{l.action}</Badge>
                    <div className="flex-grow-1">
                      <div className="small">{l.details || <span className="text-muted">(không có mô tả)</span>}</div>
                      <div className="text-muted" style={{ fontSize: '0.72rem' }}>
                        {new Date(l.createdAt).toLocaleString()}{l.ipAddress ? ` · IP ${l.ipAddress}` : ''}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div>
              {groupedPaged.groups.map(([d, items]) => (
                <div key={d} className="mb-3">
                  <div className="fw-bold mb-2 small text-primary d-inline-flex align-items-center gap-1">
                    <FiCalendar /> {d} <Badge bg="light" text="dark">{items.length}</Badge>
                  </div>
                  <div className="activity-timeline">
                    {items.map((l) => (
                      <div key={l._id} className="activity-item">
                        <div className="d-flex align-items-start gap-2">
                          <Badge bg={ACTION_COLOR[l.action] || 'dark'}>{l.action}</Badge>
                          <div className="flex-grow-1">
                            <div className="small">{l.details}</div>
                            <div className="text-muted" style={{ fontSize: '0.72rem' }}>{new Date(l.createdAt).toLocaleTimeString()}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pagination — dùng lại kiểu Nhật ký hoạt động */}
          {logs.length > 0 && (
            <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 pt-3 mt-3 border-top">
              <div className="small text-muted d-flex align-items-center gap-2">
                <span>Hiển thị <b>{pager.startIdx}</b>–<b>{pager.endIdx}</b> / <b>{pager.total}</b></span>
                <span className="text-muted">·</span>
                <span className="d-inline-flex align-items-center gap-1">
                  Mỗi trang:
                  <Form.Select size="sm" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} style={{ width: 'auto' }}>
                    {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
                  </Form.Select>
                </span>
              </div>
              <div className="d-flex align-items-center gap-2">
                <Button size="sm" variant="outline-secondary" disabled={pager.safePage <= 1} onClick={() => setPage(1)}><FiChevronsLeft /></Button>
                <Button size="sm" variant="outline-secondary" disabled={pager.safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}><FiChevronLeft /></Button>
                <span className="small">{pager.safePage} / {pager.totalPages}</span>
                <Button size="sm" variant="outline-secondary" disabled={pager.safePage >= pager.totalPages} onClick={() => setPage((p) => Math.min(pager.totalPages, p + 1))}><FiChevronRight /></Button>
                <Button size="sm" variant="outline-secondary" disabled={pager.safePage >= pager.totalPages} onClick={() => setPage(pager.totalPages)}><FiChevronsRight /></Button>
              </div>
            </div>
          )}
        </Modal.Body>
      </Modal>

      {/* Avatar zoom overlay — render qua portal ra body để luôn nằm trên
          modal Bootstrap và căn giữa viewport, tránh bị đè hoặc bị thu nhỏ
          bên trong Modal.Body. */}
      {avatarZoom && user?.avatar && typeof document !== 'undefined' && createPortal((
        <div
          onClick={() => setAvatarZoom(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 20000,
            background: 'transparent',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 24,
            animation: 'avaFade 220ms ease-out',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'relative',
              width: 'min(80vw, 80vh, 560px)',
              height: 'min(80vw, 80vh, 560px)',
              animation: 'avaZoom 320ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <img
              src={user.avatar}
              alt={user.displayName || ''}
              onClick={() => setAvatarZoom(false)}
              style={{
                display: 'block',
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                borderRadius: '50%',
                boxShadow: '0 30px 80px rgba(0,0,0,0.55)',
                cursor: 'zoom-out',
                background: '#111',
              }}
            />
            <button
              aria-label="Đóng"
              onClick={() => setAvatarZoom(false)}
              style={{
                position: 'absolute',
                top: '4%', right: '4%',
                background: 'rgba(0,0,0,0.6)',
                border: '1px solid rgba(255,255,255,0.35)',
                color: '#fff',
                width: 36, height: 36, borderRadius: 999, cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                zIndex: 2,
                backdropFilter: 'blur(4px)',
              }}
            >
              <FiX />
            </button>
          </div>
          <style>{`
            @keyframes avaFade { from { opacity: 0 } to { opacity: 1 } }
            @keyframes avaZoom { from { transform: scale(.6); opacity: 0 } to { transform: scale(1); opacity: 1 } }
          `}</style>
        </div>
      ), document.body)}
    </>
  );
};

export default UserActivityModal;
