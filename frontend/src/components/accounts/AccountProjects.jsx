import React, { useState, useRef, useEffect } from 'react';
import { FiPlus, FiEdit2, FiTrash2, FiCheck, FiX, FiFolder } from 'react-icons/fi';
import { Spinner } from 'react-bootstrap';
import { accountsApi } from '../../api/accounts';

/**
 * Danh sách project mà user đã dùng account này để làm.
 * - Nút "+" luôn hiển thị; bấm để bung ô nhập.
 * - List cuộn ngang khi dài, và giới hạn chiều cao tổng thể (con lăn) để không tràn.
 * - Có thể sửa/xóa từng project (hover để lộ nút).
 * - Lưu vào MongoDB qua /accounts/:id/projects.
 */
export default function AccountProjects({ account, onChanged, expanded = false }) {
  const [projects, setProjects] = useState(account.projects || []);
  const [adding, setAdding] = useState(false);
  const [addValue, setAddValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState('');
  const addInputRef = useRef(null);
  const editInputRef = useRef(null);

  useEffect(() => { setProjects(account.projects || []); }, [account.projects]);
  useEffect(() => { if (adding) addInputRef.current?.focus(); }, [adding]);
  useEffect(() => { if (editingId) editInputRef.current?.focus(); }, [editingId]);

  const clearError = () => setError('');

  const submitAdd = async () => {
    const name = addValue.trim();
    if (!name) { setAdding(false); return; }
    setBusy(true); clearError();
    try {
      const r = await accountsApi.addProject(account._id, name);
      setProjects(r.projects || []);
      setAddValue('');
      setAdding(false);
      onChanged && onChanged();
    } catch (e) {
      setError(e.response?.data?.message || 'Không thêm được project');
    } finally { setBusy(false); }
  };

  const submitEdit = async (proj) => {
    const name = editValue.trim();
    if (!name || name === proj.name) { setEditingId(null); return; }
    setBusy(true); clearError();
    try {
      const r = await accountsApi.updateProject(account._id, proj._id, name);
      setProjects(r.projects || []);
      setEditingId(null);
      onChanged && onChanged();
    } catch (e) {
      setError(e.response?.data?.message || 'Không sửa được project');
    } finally { setBusy(false); }
  };

  const handleDelete = async (proj) => {
    if (!window.confirm(`Xóa project "${proj.name}"?`)) return;
    setBusy(true); clearError();
    try {
      const r = await accountsApi.deleteProject(account._id, proj._id);
      setProjects(r.projects || []);
      onChanged && onChanged();
    } catch (e) {
      setError(e.response?.data?.message || 'Không xóa được');
    } finally { setBusy(false); }
  };

  return (
    <div className={`acc-projects ${expanded ? 'is-expanded' : ''}`}>
      <div className="acc-projects__head">
        <span className="acc-projects__title">
          <FiFolder /> Projects đã dùng
          <span className="acc-projects__count">{projects.length}</span>
        </span>
        {error && <span className="acc-projects__err">{error}</span>}
      </div>

      <div className="acc-projects__list">
        {projects.map((p) => (
          <div key={p._id} className={`acc-proj-chip ${editingId === p._id ? 'is-editing' : ''}`}>
            {editingId === p._id ? (
              <>
                <input
                  ref={editInputRef}
                  className="acc-proj-chip__input"
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') submitEdit(p);
                    if (e.key === 'Escape') setEditingId(null);
                  }}
                  disabled={busy}
                  maxLength={120}
                />
                <button className="acc-proj-chip__btn ok" onClick={() => submitEdit(p)} disabled={busy} title="Lưu">
                  <FiCheck />
                </button>
                <button className="acc-proj-chip__btn cancel" onClick={() => setEditingId(null)} disabled={busy} title="Hủy">
                  <FiX />
                </button>
              </>
            ) : (
              <>
                <span className="acc-proj-chip__name" title={p.name}>{p.name}</span>
                <button
                  className="acc-proj-chip__btn edit"
                  onClick={() => { setEditingId(p._id); setEditValue(p.name); }}
                  disabled={busy}
                  title="Sửa"
                >
                  <FiEdit2 />
                </button>
                <button
                  className="acc-proj-chip__btn del"
                  onClick={() => handleDelete(p)}
                  disabled={busy}
                  title="Xóa"
                >
                  <FiTrash2 />
                </button>
              </>
            )}
          </div>
        ))}

        {adding ? (
          <div className="acc-proj-chip is-adding">
            <input
              ref={addInputRef}
              className="acc-proj-chip__input"
              value={addValue}
              onChange={(e) => setAddValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitAdd();
                if (e.key === 'Escape') { setAdding(false); setAddValue(''); }
              }}
              placeholder="Tên project…"
              disabled={busy}
              maxLength={120}
            />
            <button className="acc-proj-chip__btn ok" onClick={submitAdd} disabled={busy} title="Thêm">
              {busy ? <Spinner size="sm" animation="border" /> : <FiCheck />}
            </button>
            <button className="acc-proj-chip__btn cancel" onClick={() => { setAdding(false); setAddValue(''); clearError(); }} disabled={busy} title="Hủy">
              <FiX />
            </button>
          </div>
        ) : (
          <button
            className="acc-proj-add"
            onClick={() => setAdding(true)}
            title="Thêm project mới"
            type="button"
          >
            <FiPlus />
          </button>
        )}
      </div>
    </div>
  );
}
