/**
 * AiSettingsPage — Quản lý API keys cho AI của Bee.
 * Redesign: dùng AppLayout (giữ sidebar + topbar như các mục khác),
 * layout 2 cột — rail trái là danh sách provider (nav-style), phải là chi tiết.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Container, Row, Col, Card, Button, Form, Badge, Alert, Modal, Spinner } from 'react-bootstrap';
import {
  FiPlus, FiRefreshCw, FiTrash2, FiEdit2, FiCheckCircle, FiXCircle,
  FiAlertTriangle, FiZap, FiKey, FiSearch, FiPower, FiClock, FiCpu, FiChevronRight,
} from 'react-icons/fi';
import AppLayout from '../components/layout/AppLayout';
import {
  listAiKeys, listAiProviders, createAiKey, updateAiKey,
  deleteAiKey, checkAiKeyQuota, updateAiConfig,
} from '../api/aiKeys';
import { useLanguage } from '../context/LanguageContext';
import './aiSettings.css';

const STATUS_VARIANT = {
  ok: 'success',
  quota_exceeded: 'warning',
  invalid: 'danger',
  error: 'secondary',
  unknown: 'secondary',
};
const STATUS_ICON = {
  ok: <FiCheckCircle />,
  quota_exceeded: <FiAlertTriangle />,
  invalid: <FiXCircle />,
  error: <FiAlertTriangle />,
  unknown: <FiRefreshCw />,
};

const PROVIDER_ICON = {
  gpt: '🤖', openai: '🤖', gemini: '💎', lovable: '💛',
  openrouter: '🌐', anthropic: '🧠', custom: '⚙️',
};
const providerIcon = (id) => PROVIDER_ICON[id] || '✨';

const AiSettingsPage = () => {
  const { t } = useLanguage();
  const [providers, setProviders] = useState([]);
  const [items, setItems] = useState([]);
  const [config, setConfig] = useState({ activeProvider: 'lovable', providerModel: '', autoFailover: true });
  const [selected, setSelected] = useState('lovable');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [showEdit, setShowEdit] = useState(false);
  const [editing, setEditing] = useState(null);
  const [savingCfg, setSavingCfg] = useState(false);
  const [checkingId, setCheckingId] = useState('');
  const [checkingAll, setCheckingAll] = useState(false);
  const [search, setSearch] = useState('');

  const statusLabel = (s) => t(`aiSettings.status.${s || 'unknown'}`);

  const load = async () => {
    setLoading(true); setErr('');
    try {
      const [p, list] = await Promise.all([listAiProviders(), listAiKeys()]);
      setProviders(p.providers || []);
      setItems(list.items || []);
      setConfig(list.config || config);
      setSelected(list.config?.activeProvider || 'lovable');
    } catch (e) {
      setErr(e?.response?.data?.message || e.message);
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []); // eslint-disable-line

  const byProvider = useMemo(() => {
    const map = {};
    for (const it of items) (map[it.provider] ||= []).push(it);
    return map;
  }, [items]);

  const okCountByProvider = (pid) =>
    (byProvider[pid] || []).filter((k) => k.enabled && (k.status === 'ok' || k.status === 'unknown')).length;

  const currentProvider = providers.find((p) => p.id === selected) || { id: selected, label: selected };
  const listOfSelected = (byProvider[selected] || []).filter((it) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (it.label + ' ' + (it.model || '') + ' ' + (it.masked || '')).toLowerCase().includes(q);
  });

  const totalKeys = items.length;
  const readyKeys = items.filter((k) => k.enabled && k.status === 'ok').length;

  const openCreate = () => { setEditing(null); setShowEdit(true); };
  const openEdit = (item) => { setEditing(item); setShowEdit(true); };

  const onSaveKey = async (payload) => {
    try {
      if (editing) await updateAiKey(editing.id, payload);
      else await createAiKey({ ...payload, provider: selected });
      setShowEdit(false);
      await load();
    } catch (e) { alert(e?.response?.data?.message || e.message); }
  };

  const onDelete = async (item) => {
    if (!window.confirm(t('aiSettings.confirmDelete', { label: item.label }))) return;
    await deleteAiKey(item.id);
    await load();
  };

  const onCheck = async (item) => {
    setCheckingId(item.id);
    try {
      const { item: updated } = await checkAiKeyQuota(item.id);
      setItems((prev) => prev.map((k) => (k.id === updated.id ? updated : k)));
    } catch (e) { alert(e?.response?.data?.message || e.message); }
    finally { setCheckingId(''); }
  };

  const onCheckAll = async () => {
    if (!listOfSelected.length) return;
    setCheckingAll(true);
    try {
      for (const it of listOfSelected) {
        try {
          const { item: updated } = await checkAiKeyQuota(it.id);
          setItems((prev) => prev.map((k) => (k.id === updated.id ? updated : k)));
        } catch { /* skip */ }
      }
    } finally { setCheckingAll(false); }
  };

  const onSaveConfig = async (patch) => {
    setSavingCfg(true);
    try {
      const { config: c } = await updateAiConfig(patch);
      setConfig(c);
    } catch (e) { alert(e?.response?.data?.message || e.message); }
    finally { setSavingCfg(false); }
  };

  return (
    <AppLayout>
      <Container fluid className="ai-settings py-4 px-4">
        {/* Page header */}
        <div className="ai-page-head mb-4">
          <div className="d-flex align-items-center justify-content-between flex-wrap gap-3">
            <div className="d-flex align-items-center gap-3">
              <div className="ai-page-head__badge"><FiZap /></div>
              <div>
                <h2 className="mb-1" style={{ fontFamily: 'var(--font-heading)' }}>{t('aiSettings.title')}</h2>
                <div
                  className="text-secondary small"
                  dangerouslySetInnerHTML={{ __html: t('aiSettings.subtitle') }}
                />
              </div>
            </div>
            <div className="d-flex gap-2">
              <div className="ai-stat">
                <span className="ai-stat__num">{readyKeys}</span>
                <span className="ai-stat__lbl">{t('aiSettings.readyKeys')}</span>
              </div>
              <div className="ai-stat">
                <span className="ai-stat__num">{totalKeys}</span>
                <span className="ai-stat__lbl">{t('aiSettings.totalKeys')}</span>
              </div>
              <Button variant="outline-secondary" onClick={load} disabled={loading}>
                <FiRefreshCw className={loading ? 'spin me-1' : 'me-1'} /> {t('aiSettings.refresh')}
              </Button>
            </div>
          </div>
        </div>

        {err && <Alert variant="danger" onClose={() => setErr('')} dismissible>{err}</Alert>}

        <Row className="g-4">
          {/* LEFT RAIL — providers nav */}
          <Col lg={4} xl={3}>
            <Card className="glass-panel border-0 shadow-sm ai-rail h-100">
              <Card.Body className="p-3">
                <div className="ai-rail__label">
                  <FiCpu /> {t('aiSettings.providerOfBee')}
                </div>
                <Form.Select
                  size="sm"
                  className="mb-3"
                  value={config.activeProvider}
                  onChange={(e) => onSaveConfig({ activeProvider: e.target.value })}
                  disabled={savingCfg}
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>{providerIcon(p.id)}  {p.label}</option>
                  ))}
                </Form.Select>

                <div className="ai-switch mb-3">
                  <div className="d-flex align-items-center gap-2">
                    <FiPower /> <span className="fw-semibold">{t('aiSettings.autoFailover')}</span>
                  </div>
                  <Form.Check
                    type="switch"
                    id="auto-failover"
                    checked={!!config.autoFailover}
                    onChange={(e) => onSaveConfig({ autoFailover: e.target.checked })}
                    disabled={savingCfg}
                  />
                </div>

                <hr className="my-3" />
                <div className="ai-rail__label mb-2"><FiKey /> {t('aiSettings.providerList')}</div>

                <div className="ai-nav">
                  {providers.map((p) => {
                    const list = byProvider[p.id] || [];
                    const isActive = selected === p.id;
                    const isBeeProvider = config.activeProvider === p.id;
                    const okCount = okCountByProvider(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className={`ai-nav__item ${isActive ? 'is-active' : ''}`}
                        onClick={() => setSelected(p.id)}
                      >
                        <span className="ai-nav__icon">{providerIcon(p.id)}</span>
                        <span className="ai-nav__body">
                          <span className="ai-nav__title">
                            {p.label}
                            {isBeeProvider && <span className="ai-nav__pin" title={t('aiSettings.beePinTitle')}>{t('aiSettings.beePin')}</span>}
                          </span>
                          <span className="ai-nav__meta">
                            {t('aiSettings.keysSummary', { count: list.length, ok: okCount })}
                          </span>
                        </span>
                        <FiChevronRight className="ai-nav__chev" />
                      </button>
                    );
                  })}
                </div>
              </Card.Body>
            </Card>
          </Col>

          {/* RIGHT — detail */}
          <Col lg={8} xl={9}>
            <Card className="glass-panel border-0 shadow-sm mb-3">
              <Card.Body className="p-4">
                <div className="d-flex justify-content-between align-items-start flex-wrap gap-3 mb-3">
                  <div className="d-flex align-items-center gap-3">
                    <div className="ai-provider-badge">{providerIcon(currentProvider.id)}</div>
                    <div>
                      <div className="h5 mb-1" style={{ fontFamily: 'var(--font-heading)' }}>
                        {currentProvider.label}
                        {config.activeProvider === currentProvider.id && (
                          <Badge bg="warning" text="dark" className="ms-2">{t('aiSettings.inUseBadge')}</Badge>
                        )}
                      </div>
                      <div className="small text-secondary">
                        <code>{currentProvider.defaultBaseUrl || t('aiSettings.customEndpoint')}</code>
                        <span className="mx-2">·</span>
                        {t('aiSettings.defaultModelLabel')} <code>{currentProvider.defaultModel || '—'}</code>
                      </div>
                    </div>
                  </div>
                  <div className="d-flex gap-2">
                    <Button variant="outline-info" onClick={onCheckAll} disabled={checkingAll || !listOfSelected.length}>
                      {checkingAll ? <Spinner size="sm" className="me-1" /> : <FiRefreshCw className="me-1" />}
                      {t('aiSettings.checkAll')}
                    </Button>
                    <Button variant="primary" onClick={openCreate}>
                      <FiPlus className="me-1" /> {t('aiSettings.addKey')}
                    </Button>
                  </div>
                </div>

                <Form.Group className="mb-3">
                  <Form.Label className="small text-secondary">
                    {t('aiSettings.modelOverride')} <span className="text-muted">{t('aiSettings.modelOverrideHint')}</span>
                  </Form.Label>
                  <Form.Control
                    placeholder={currentProvider.defaultModel || t('aiSettings.modelPh')}
                    defaultValue={config.providerModel}
                    onBlur={(e) => e.target.value !== config.providerModel && onSaveConfig({ providerModel: e.target.value })}
                  />
                </Form.Group>

                <div className="ai-search">
                  <FiSearch />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('aiSettings.searchPh')}
                  />
                </div>
              </Card.Body>
            </Card>

            {/* Keys list */}
            {loading ? (
              <div className="text-center py-5"><Spinner /></div>
            ) : listOfSelected.length === 0 ? (
              <Card className="glass-panel border-0 shadow-sm">
                <Card.Body className="text-center py-5">
                  <div className="ai-empty-icon"><FiKey /></div>
                  <h5 className="mt-2">{t('aiSettings.emptyTitle')}</h5>
                  <p
                    className="text-secondary mb-3"
                    dangerouslySetInnerHTML={{ __html: t('aiSettings.emptyDesc', { provider: currentProvider.label }) }}
                  />
                  <Button variant="primary" onClick={openCreate}>
                    <FiPlus className="me-1" /> {t('aiSettings.addFirst')}
                  </Button>
                </Card.Body>
              </Card>
            ) : (
              <div className="ai-key-grid">
                {listOfSelected.map((it, idx) => {
                  const variant = STATUS_VARIANT[it.status] || STATUS_VARIANT.unknown;
                  const icon = STATUS_ICON[it.status] || STATUS_ICON.unknown;
                  const cooling = it.cooldownUntil && new Date(it.cooldownUntil) > new Date();
                  const isInUse = config.activeProvider === it.provider && it.enabled;
                  let statusClass = '';
                  if (it.enabled) {
                    if (it.status === 'ok') statusClass = 'is-ok';
                    else if (it.status === 'quota_exceeded') statusClass = 'is-quota';
                    else if (it.status === 'invalid' || it.status === 'error') statusClass = 'is-invalid';
                  }
                  return (
                    <Card key={it.id} className={`glass-panel border-0 shadow-sm ai-key-card ${statusClass} ${isInUse ? 'is-inuse' : ''} ${!it.enabled ? 'is-off' : ''}`}>

                      <Card.Body className="p-3">
                        <div className="d-flex align-items-start justify-content-between gap-2 mb-2">
                          <div className="d-flex align-items-center gap-2 min-w-0">
                            <span className="ai-key-card__num">#{idx + 1}</span>
                            <div className="min-w-0">
                              <div className="fw-bold text-truncate" title={it.label}>{it.label}</div>
                              <code className="small text-secondary d-block text-truncate">{it.masked}</code>
                            </div>
                          </div>
                          <Badge bg={variant} className="d-inline-flex align-items-center gap-1 flex-shrink-0">
                            {icon} {statusLabel(it.status)}
                          </Badge>
                        </div>

                        <div className="ai-key-card__meta">
                          <span><FiCpu /> {it.model || currentProvider.defaultModel || '—'}</span>
                          {cooling && (
                            <span className="text-warning">
                              <FiClock /> {t('aiSettings.cooldownUntil', { time: new Date(it.cooldownUntil).toLocaleTimeString() })}
                            </span>
                          )}
                          {!it.enabled && <span className="text-secondary">{t('aiSettings.off')}</span>}
                        </div>

                        {it.statusNote && (
                          <div className="small text-secondary mt-2 ai-key-card__note" title={it.statusNote}>
                            {it.statusNote.slice(0, 120)}{it.statusNote.length > 120 ? '…' : ''}
                          </div>
                        )}

                        <div className="d-flex gap-2 mt-3 flex-wrap">
                          <Button
                            size="sm" variant="outline-info"
                            onClick={() => onCheck(it)} disabled={checkingId === it.id}
                          >
                            {checkingId === it.id
                              ? <><Spinner size="sm" className="me-1" /> {t('aiSettings.checking')}</>
                              : <><FiRefreshCw className="me-1" /> {t('aiSettings.checkQuota')}</>}
                          </Button>
                          <Button size="sm" variant="outline-secondary" onClick={() => openEdit(it)}>
                            <FiEdit2 className="me-1" /> {t('aiSettings.edit')}
                          </Button>
                          <Button size="sm" variant="outline-danger" className="ms-auto" onClick={() => onDelete(it)}>
                            <FiTrash2 />
                          </Button>
                        </div>
                      </Card.Body>
                    </Card>
                  );
                })}
              </div>
            )}
          </Col>
        </Row>

        <KeyEditor
          show={showEdit}
          onHide={() => setShowEdit(false)}
          editing={editing}
          provider={currentProvider}
          onSave={onSaveKey}
        />
      </Container>
    </AppLayout>
  );
};

const KeyEditor = ({ show, onHide, editing, provider, onSave }) => {
  const { t } = useLanguage();
  const [form, setForm] = useState({ label: '', key: '', model: '', baseUrl: '', enabled: true });
  useEffect(() => {
    if (editing) setForm({ label: editing.label, key: '', model: editing.model || '', baseUrl: editing.baseUrl || '', enabled: editing.enabled });
    else setForm({ label: '', key: '', model: '', baseUrl: '', enabled: true });
  }, [editing, show]);

  const submit = (e) => {
    e.preventDefault();
    const payload = { ...form };
    if (editing && !payload.key) delete payload.key;
    onSave(payload);
  };

  return (
    <Modal show={show} onHide={onHide} centered>
      <Form onSubmit={submit}>
        <Modal.Header closeButton>
          <Modal.Title className="d-flex align-items-center gap-2">
            <FiKey /> {editing ? t('aiSettings.editor.editTitle') : t('aiSettings.editor.newTitle', { provider: provider.label })}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Form.Group className="mb-3">
            <Form.Label>{t('aiSettings.editor.label')}</Form.Label>
            <Form.Control required value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })}
              placeholder={t('aiSettings.editor.labelPh')} />
          </Form.Group>
          <Form.Group className="mb-3">
            <Form.Label>
              {t('aiSettings.editor.apiKey')} {editing && <span className="text-secondary small">{t('aiSettings.editor.apiKeyHintEdit')}</span>}
            </Form.Label>
            <Form.Control type="password" value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })}
              placeholder={editing ? t('aiSettings.editor.apiKeyPhEdit') : t('aiSettings.editor.apiKeyPh')} />
          </Form.Group>
          <Form.Group className="mb-3">
            <Form.Label>{t('aiSettings.editor.modelDefault')}</Form.Label>
            <Form.Control value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })}
              placeholder={provider.defaultModel || t('aiSettings.modelPh')} />
          </Form.Group>
          {provider.id === 'custom' && (
            <Form.Group className="mb-3">
              <Form.Label>{t('aiSettings.editor.baseUrl')}</Form.Label>
              <Form.Control value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
                placeholder={t('aiSettings.editor.baseUrlPh')} />
            </Form.Group>
          )}
          <Form.Check type="switch" id="key-enabled" label={t('aiSettings.editor.enabledSwitch')}
            checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={onHide}>{t('aiSettings.editor.cancel')}</Button>
          <Button type="submit" variant="primary">{editing ? t('aiSettings.editor.save') : t('aiSettings.editor.add')}</Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default AiSettingsPage;
