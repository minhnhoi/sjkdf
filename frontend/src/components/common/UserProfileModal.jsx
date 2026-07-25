import React, { useEffect, useState } from 'react';
import { Modal, Spinner, Badge, ListGroup } from 'react-bootstrap';
import { FiShield, FiUser, FiHash, FiCalendar } from 'react-icons/fi';
import UserAvatar from './UserAvatar';
import { usersApi } from '../../api/users';

/**
 * Modal hiển thị hồ sơ công khai của 1 user.
 * Props:
 *  - show, onHide
 *  - name: tên gợi ý (từ @mention), hoặc
 *  - publicId: 18 chữ số
 */
const UserProfileModal = ({ show, onHide, name, publicId }) => {
  const [loading, setLoading] = useState(false);
  const [users, setUsers] = useState([]);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!show) return;
    setSelected(null);
    setUsers([]);
    setError('');
    if (!name && !publicId) return;
    setLoading(true);
    usersApi
      .lookup({ name, publicId })
      .then((r) => {
        const list = r?.users || [];
        setUsers(list);
        if (list.length === 1) setSelected(list[0]);
        if (list.length === 0) setError('Không tìm thấy người dùng phù hợp.');
      })
      .catch((e) => setError(e?.response?.data?.message || 'Không thể tra cứu người dùng.'))
      .finally(() => setLoading(false));
  }, [show, name, publicId]);

  const renderCard = (u) => (
    <div className="text-center py-3">
      <div className="d-flex justify-content-center mb-3">
        <UserAvatar src={u.avatar} name={u.displayName} role={u.role} size={128} showRing />
      </div>
      <h5 className={`fw-bold mb-1 d-flex align-items-center justify-content-center gap-1${u.role === 'admin' ? ' author-name--admin' : ''}`}>
        {u.role === 'admin' && <FiShield className="text-primary" />} {u.displayName}
      </h5>
      <div className="text-muted small mb-2">
        {u.role === 'admin' ? (
          <Badge bg="primary">Quản trị viên</Badge>
        ) : (
          <Badge bg="secondary">Thành viên</Badge>
        )}
        {!u.isActive && <Badge bg="danger" className="ms-1">Đã khóa</Badge>}
      </div>
      <div className="small text-muted d-flex flex-column align-items-center gap-1">
        <div className="d-inline-flex align-items-center gap-1">
          <FiHash /> <code style={{ letterSpacing: 1 }}>{u.publicId || '—'}</code>
        </div>
        {u.createdAt && (
          <div className="d-inline-flex align-items-center gap-1">
            <FiCalendar /> Tham gia {new Date(u.createdAt).toLocaleDateString('vi-VN')}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <Modal show={show} onHide={onHide} centered size="sm">
      <Modal.Header closeButton>
        <Modal.Title className="h6 mb-0 d-flex align-items-center gap-2">
          <FiUser /> Hồ sơ người dùng
        </Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {loading && (
          <div className="text-center py-4">
            <Spinner animation="border" size="sm" /> <span className="ms-2">Đang tải…</span>
          </div>
        )}
        {!loading && error && <div className="text-center text-muted py-3">{error}</div>}
        {!loading && !error && selected && renderCard(selected)}
        {!loading && !error && !selected && users.length > 1 && (
          <>
            <div className="small text-muted mb-2">Có {users.length} người trùng tên, chọn 1:</div>
            <ListGroup variant="flush">
              {users.map((u) => (
                <ListGroup.Item
                  key={u.publicId || u.displayName}
                  action
                  onClick={() => setSelected(u)}
                  className="d-flex align-items-center gap-2"
                >
                  <UserAvatar src={u.avatar} name={u.displayName} role={u.role} size={32} />
                  <div className="flex-grow-1">
                    <div className="fw-semibold">{u.displayName}</div>
                    <div className="small text-muted"><FiHash /> {u.publicId}</div>
                  </div>
                </ListGroup.Item>
              ))}
            </ListGroup>
          </>
        )}
      </Modal.Body>
    </Modal>
  );
};

export default UserProfileModal;
