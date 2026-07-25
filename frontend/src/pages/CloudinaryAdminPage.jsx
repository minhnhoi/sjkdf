import React, { useEffect, useState } from 'react';
import { Form, Row, Col, Modal, Button } from 'react-bootstrap';
import {
  FiPlus, FiEdit3, FiTrash2, FiRefreshCw, FiActivity,
  FiCheckCircle, FiXCircle, FiHelpCircle, FiCloud, FiInbox, FiDownloadCloud,
} from 'react-icons/fi';
import AppLayout from '../components/layout/AppLayout';
import { useLanguage } from '../context/LanguageContext';
import { cloudinaryApi } from '../api/cloudinary';
import './CloudinaryAdmin.css';

const GB = 1024 * 1024 * 1024;
const fmtBytes = (n) => {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v < 10 ? 2 : 1)} ${u[i]}`;
};

const emptyForm = {
  index: 1,
  name: '',
  cloudName: '',
  apiKey: '',
  apiSecret: '',
  capacityGB: 25,
  enabled: true,
  note: '',
};

const CloudinaryAdminPage = () => {
  const { t } = useLanguage();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const [pingingId, setPingingId] = useState(null);
  const [pingingAll, setPingingAll] = useState(false);

  const reload = async () => {
    setLoading(true);
    try {
      const r = await cloudinaryApi.listBuckets();
      setItems(r.items || []);
    } catch (e) {
      setError(e?.response?.data?.message || e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { reload(); }, []);

  const pingOne = async (b) => {
    setPingingId(b._id);
    try {
      await cloudinaryApi.pingBucket(b._id);
      await reload();
    } catch (e) {
      setError(e?.response?.data?.message || e.message);
    } finally {
      setPingingId(null);
    }
  };

  const pingAll = async () => {
    setPingingAll(true);
    try {
      const r = await cloudinaryApi.pingAll();
      setItems(r.items || []);
    } catch (e) {
      setError(e?.response?.data?.message || e.message);
    } finally {
      setPingingAll(false);
    }
  };

  const openCreate = () => {
    const nextIndex = (items.reduce((m, x) => Math.max(m, x.index || 0), 0) || 0) + 1;
    setForm({ ...emptyForm, index: nextIndex });
    setEditingId(null);
    setShowModal(true);
  };

  const openEdit = (b) => {
    setForm({
      index: b.index,
      name: b.name,
      cloudName: b.cloudName,
      apiKey: b.apiKey,
      apiSecret: '',
      capacityGB: Math.round((b.capacityBytes || 0) / GB * 10) / 10,
      enabled: b.enabled,
      note: b.note || '',
    });
    setEditingId(b._id);
    setShowModal(true);
  };

  const save = async () => {
    setError('');
    try {
      const payload = {
        index: Number(form.index),
        name: form.name.trim(),
        cloudName: form.cloudName.trim(),
        apiKey: form.apiKey.trim(),
        capacityBytes: Math.round(Number(form.capacityGB) * GB),
        enabled: !!form.enabled,
        note: form.note,
      };
      if (form.apiSecret) payload.apiSecret = form.apiSecret.trim();

      if (editingId) {
        await cloudinaryApi.updateBucket(editingId, payload);
      } else {
        if (!form.apiSecret) throw new Error(t('cloudinary.errors.needSecret'));
        await cloudinaryApi.createBucket(payload);
      }
      setShowModal(false);
      reload();
    } catch (e) {
      setError(e?.response?.data?.message || e.message);
    }
  };

  const toggleEnabled = async (b) => {
    await cloudinaryApi.updateBucket(b._id, { enabled: !b.enabled });
    reload();
  };

  const remove = async (b) => {
    if (!confirm(t('cloudinary.confirm.delete', { index: b.index, name: b.name }))) return;
    await cloudinaryApi.deleteBucket(b._id);
    reload();
  };

  const [syncingId, setSyncingId] = useState(null);
  const syncFromCloudinary = async (b) => {
    if (!confirm(t('cloudinary.confirm.syncFromCloudinary', { name: b.name }))) return;
    setSyncingId(b._id);
    try {
      await cloudinaryApi.syncFromCloudinary(b._id);
      await reload();
    } catch (e) {
      alert(e?.response?.data?.message || e.message || 'Sync thất bại');
    } finally {
      setSyncingId(null);
    }
  };

  const StatusBadge = ({ b }) => {
    if (b.apiStatus === 'alive')
      return (
        <span className="cld-status cld-status--alive">
          {t('cloudinary.status.alive')} {b.apiLatencyMs ? `(${b.apiLatencyMs}ms)` : ''}
        </span>
      );
    if (b.apiStatus === 'dead')
      return (
        <span className="cld-status cld-status--dead" title={b.apiError || ''}>
          <FiXCircle /> {t('cloudinary.status.dead')}
        </span>
      );
    return (
      <span className="cld-status cld-status--unknown">
        <FiHelpCircle /> {t('cloudinary.status.unknown')}
      </span>
    );
  };

  const totalUsed = items.reduce((s, x) => s + (x.usedBytes || 0), 0);
  const totalCap = items.reduce((s, x) => s + (x.capacityBytes || 0), 0);
  const activeBucket = items.find((b) => b.enabled && (b.usedBytes || 0) < (b.capacityBytes || 0));
  const totalPct = totalCap ? (totalUsed / totalCap) * 100 : 0;

  const barVariant = (p) => (p > 90 ? 'danger' : p > 70 ? 'warn' : 'ok');

  return (
    <AppLayout>
      <div className="cld-page">
        <div className="cld-header">
          <div>
            <h1 className="cld-title">
              <span className="cld-title-icon"><FiCloud /></span>
              <span className="cld-title-gradient">{t('cloudinary.title')}</span>
            </h1>
            <div className="cld-subtitle">{t('cloudinary.subtitle')}</div>
          </div>
          <div className="cld-toolbar">
            <button className="cld-btn cld-btn--ghost" onClick={reload}>
              <FiRefreshCw /> {t('cloudinary.refresh')}
            </button>
            <button className="cld-btn cld-btn--info" onClick={pingAll} disabled={pingingAll}>
              {pingingAll ? <span className="cld-spinner" /> : <FiActivity />}
              {t('cloudinary.pingAll')}
            </button>
            <button className="cld-btn cld-btn--primary" onClick={openCreate}>
              <FiPlus /> {t('cloudinary.addBucket')}
            </button>
          </div>
        </div>

        <div className="cld-stats">
          <div className="cld-stat">
            <div className="cld-stat__label">{t('cloudinary.stats.totalBuckets')}</div>
            <div className="cld-stat__value">{items.length}</div>
            <div className="cld-stat__row">
              <span className="cld-chip cld-chip--ok">{t('cloudinary.stats.enabled')}: {items.filter((x) => x.enabled).length}</span>
              <span className="cld-chip cld-chip--info">{t('cloudinary.stats.alive')}: {items.filter((x) => x.apiStatus === 'alive').length}</span>
              <span className="cld-chip cld-chip--danger">{t('cloudinary.stats.dead')}: {items.filter((x) => x.apiStatus === 'dead').length}</span>
            </div>
          </div>
          <div className="cld-stat">
            <div className="cld-stat__label">{t('cloudinary.stats.totalCapacity')}</div>
            <div className="cld-stat__value" style={{ fontSize: '1.15rem' }}>
              {fmtBytes(totalUsed)} <span style={{ color: '#94a3b8', fontWeight: 500 }}>/ {fmtBytes(totalCap)}</span>
            </div>
            <div className="cld-progress">
              <div className={`cld-progress__fill cld-progress__fill--${barVariant(totalPct)}`} style={{ width: `${totalPct}%` }} />
            </div>
          </div>
          <div className="cld-stat">
            <div className="cld-stat__label">{t('cloudinary.stats.activeBucket')}</div>
            <div className="cld-stat__value" style={{ fontSize: '1.1rem' }}>
              {activeBucket ? `#${activeBucket.index} — ${activeBucket.name}` : t('cloudinary.stats.empty')}
            </div>
            <div className="cld-stat__hint">{t('cloudinary.stats.activeHint')}</div>
          </div>
        </div>

        {error && (
          <div className="cld-error">
            <span>{error}</span>
            <button onClick={() => setError('')} aria-label="close">×</button>
          </div>
        )}

        <div className="cld-tablewrap">
          <table className="cld-table">
            <thead>
              <tr>
                <th style={{ width: 70 }}>{t('cloudinary.table.index')}</th>
                <th>{t('cloudinary.table.name')}</th>
                <th>{t('cloudinary.table.cloudName')}</th>
                <th style={{ width: 220 }}>{t('cloudinary.table.capacity')}</th>
                <th style={{ width: 130 }}>{t('cloudinary.table.remaining')}</th>
                <th style={{ width: 80 }}>{t('cloudinary.table.files')}</th>
                <th style={{ width: 90 }}>{t('cloudinary.table.toggle')}</th>
                <th style={{ width: 180 }}>{t('cloudinary.table.apiStatus')}</th>
                <th style={{ width: 180 }}>{t('cloudinary.table.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={9}><div className="cld-empty"><span className="cld-spinner" style={{ margin: '0 auto' }} /> {t('cloudinary.loading')}</div></td></tr>
              )}
              {!loading && items.length === 0 && (
                <tr><td colSpan={9}>
                  <div className="cld-empty">
                    <div className="cld-empty__icon"><FiInbox /></div>
                    <div>{t('cloudinary.emptyList')}</div>
                  </div>
                </td></tr>
              )}
              {items.map((b) => (
                <tr key={b._id}>
                  <td><span className="cld-idx">#{b.index}</span></td>
                  <td>
                    <div className="cld-name">{b.name}</div>
                    {b.note && <div className="cld-note">{b.note}</div>}
                  </td>
                  <td><span className="cld-cloudname">{b.cloudName}</span></td>
                  <td>
                    <div className="cld-cap">{fmtBytes(b.usedBytes)} / {fmtBytes(b.capacityBytes)}</div>
                    <div className="cld-progress">
                      <div
                        className={`cld-progress__fill cld-progress__fill--${barVariant(b.usagePercent)}`}
                        style={{ width: `${b.usagePercent || 0}%` }}
                      />
                    </div>
                  </td>
                  <td>
                    <span className={b.remainingBytes <= 0 ? 'cld-remain-bad' : 'cld-remain-ok'}>
                      {fmtBytes(b.remainingBytes)}
                    </span>
                  </td>
                  <td>{b.fileCount || 0}</td>
                  <td>
                    <button
                      className={`cld-toggle ${b.enabled ? 'cld-toggle--on' : ''}`}
                      onClick={() => toggleEnabled(b)}
                      aria-label="toggle"
                    />
                  </td>
                  <td>
                    <StatusBadge b={b} />
                    {b.apiCheckedAt && (
                      <div className="cld-note" style={{ marginTop: 4 }}>
                        {new Date(b.apiCheckedAt).toLocaleString()}
                      </div>
                    )}
                  </td>
                  <td>
                    <div className="cld-actions">
                      <button className="cld-icon-btn" onClick={() => pingOne(b)} disabled={pingingId === b._id} title={t('cloudinary.actions.pingApi')}>
                        {pingingId === b._id ? <span className="cld-spinner" /> : <FiActivity />}
                      </button>
                      <button className="cld-icon-btn" onClick={() => openEdit(b)} title={t('cloudinary.actions.edit')}><FiEdit3 /></button>
                      <button
                        className="cld-icon-btn cld-icon-btn--warn"
                        onClick={() => syncFromCloudinary(b)}
                        disabled={syncingId === b._id}
                        title={t('cloudinary.actions.syncFromCloudinary')}
                      >
                        {syncingId === b._id ? <span className="cld-spinner" /> : <FiDownloadCloud />}
                      </button>
                      <button className="cld-icon-btn cld-icon-btn--danger" onClick={() => remove(b)} title={t('cloudinary.actions.delete')}><FiTrash2 /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Modal show={showModal} onHide={() => setShowModal(false)} centered>
          <Modal.Header closeButton>
            <Modal.Title>{editingId ? t('cloudinary.modal.editTitle') : t('cloudinary.modal.addTitle')}</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <Row className="g-3">
              <Col md={4}>
                <Form.Label>{t('cloudinary.modal.indexLabel')}</Form.Label>
                <Form.Control type="number" min={1} value={form.index}
                  onChange={(e) => setForm({ ...form, index: e.target.value })} />
                <Form.Text muted>{t('cloudinary.modal.indexHelp')}</Form.Text>
              </Col>
              <Col md={8}>
                <Form.Label>{t('cloudinary.modal.nameLabel')}</Form.Label>
                <Form.Control value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={t('cloudinary.modal.namePlaceholder')} />
              </Col>
              <Col md={12}>
                <Form.Label>{t('cloudinary.modal.cloudNameLabel')}</Form.Label>
                <Form.Control value={form.cloudName} onChange={(e) => setForm({ ...form, cloudName: e.target.value })}
                  placeholder="my-cloud-name" />
              </Col>
              <Col md={6}>
                <Form.Label>{t('cloudinary.modal.apiKeyLabel')}</Form.Label>
                <Form.Control value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                  placeholder="123456789012345" />
              </Col>
              <Col md={6}>
                <Form.Label>{t('cloudinary.modal.apiSecretLabel')}</Form.Label>
                <Form.Control type="password" value={form.apiSecret}
                  onChange={(e) => setForm({ ...form, apiSecret: e.target.value })}
                  placeholder={editingId ? t('cloudinary.modal.apiSecretPlaceholderEdit') : t('cloudinary.modal.apiSecretPlaceholderAdd')} />
              </Col>
              <Col md={6}>
                <Form.Label>{t('cloudinary.modal.capacityLabel')}</Form.Label>
                <Form.Control type="number" min={1} step={0.5}
                  value={form.capacityGB} onChange={(e) => setForm({ ...form, capacityGB: e.target.value })} />
                <Form.Text muted>{t('cloudinary.modal.capacityHelp')}</Form.Text>
              </Col>
              <Col md={6} className="d-flex align-items-end">
                <Form.Check type="switch" label={t('cloudinary.modal.enabledLabel')} checked={form.enabled}
                  onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
              </Col>
              <Col md={12}>
                <Form.Label>{t('cloudinary.modal.noteLabel')}</Form.Label>
                <Form.Control as="textarea" rows={2} value={form.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })} />
              </Col>
            </Row>
            {error && <div className="cld-error mt-3">{error}</div>}
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onClick={() => setShowModal(false)}>{t('common.cancel')}</Button>
            <Button variant="primary" onClick={save}>{t('common.save')}</Button>
          </Modal.Footer>
        </Modal>
      </div>
    </AppLayout>
  );
};

export default CloudinaryAdminPage;
