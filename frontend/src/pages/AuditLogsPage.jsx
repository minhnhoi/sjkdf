import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Container, Card, Row, Col, Form, Button, Table, Badge, Spinner } from 'react-bootstrap';
import { FiDownload, FiRefreshCcw, FiFilter, FiFileText, FiChevronLeft, FiChevronRight, FiChevronsLeft, FiChevronsRight } from 'react-icons/fi';
import { useLanguage } from '../context/LanguageContext';
import AppLayout from '../components/layout/AppLayout';
import LivePill from '../components/common/LivePill';
import api from '../api/axios';
import { downloadCsv } from '../utils/exportCsv';

const ACTION_COLORS = {
  LOGIN: 'success', REGISTER: 'info', LOGOUT: 'secondary',
  APPROVE_REQUEST: 'success', REJECT_REQUEST: 'warning',
  AUTO_REVOKE_REQUEST: 'dark', REVOKE_REQUEST: 'dark',
  CREATE_SERVICE: 'primary', UPDATE_SERVICE: 'primary', DELETE_SERVICE: 'danger',
  CREATE_ACCOUNT: 'primary', UPDATE_ACCOUNT: 'primary', DELETE_ACCOUNT: 'danger',
  VIEW_CREDENTIALS: 'info', UPDATE_USER: 'primary', DELETE_USER: 'danger',
  CHANGE_PASSWORD: 'warning', ACCOUNT_LOCKED: 'danger',
};

const fmt = (d) => { try { return new Date(d).toLocaleString('vi-VN'); } catch { return d; } };

const PAGE_SIZES = [10, 20, 50, 100];

const AuditLogsPage = () => {
  const { t } = useLanguage();
  const [logs, setLogs] = useState([]);
  const [actions, setActions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [filters, setFilters] = useState({
    action: '', targetType: '', from: '', to: '', q: '',
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Debounce search box so we don't hammer the DB on every keystroke
  const [qDebounced, setQDebounced] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setQDebounced(filters.q.trim()), 350);
    return () => clearTimeout(id);
  }, [filters.q]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [filters.action, filters.targetType, filters.from, filters.to, qDebounced, pageSize]);

  const abortRef = useRef(null);

  const load = useCallback(async () => {
    // Cancel any in-flight request from the previous page
    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setLoading(true);
    try {
      const params = { page, pageSize };
      if (filters.action) params.action = filters.action;
      if (filters.targetType) params.targetType = filters.targetType;
      if (filters.from) params.from = filters.from;
      if (filters.to) params.to = filters.to;
      if (qDebounced) params.q = qDebounced;
      const res = await api.get('/audit-logs', { params, signal: ctrl.signal });
      setLogs(res.data.logs || []);
      setTotal(res.data.total || 0);
      setTotalPages(res.data.totalPages || 1);
    } catch (e) {
      if (e.name !== 'CanceledError' && e.name !== 'AbortError') console.error(e);
    } finally {
      if (abortRef.current === ctrl) setLoading(false);
    }
  }, [filters.action, filters.targetType, filters.from, filters.to, qDebounced, page, pageSize]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    api.get('/audit-logs/actions').then((r) => setActions(r.data.actions || [])).catch(() => {});
  }, []);

  // Cleanup on unmount: drop cached rows so we don't hold hundreds of records
  // in memory when the user leaves the page.
  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
      setLogs([]);
      setActions([]);
      setTotal(0);
      setTotalPages(1);
    };
  }, []);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const params = { all: 1, limit: 2000 };
      if (filters.action) params.action = filters.action;
      if (filters.targetType) params.targetType = filters.targetType;
      if (filters.from) params.from = filters.from;
      if (filters.to) params.to = filters.to;
      if (qDebounced) params.q = qDebounced;
      const res = await api.get('/audit-logs', { params });
      const rows = res.data.logs || [];
      downloadCsv(`audit-logs-${new Date().toISOString().slice(0, 10)}`, rows, [
        { key: 'createdAt', label: t('cols.time'), value: (r) => fmt(r.createdAt) },
        { key: 'user', label: t('cols.user'), value: (r) => r.userId?.email || r.userId?._id || '' },
        { key: 'displayName', label: t('cols.displayName'), value: (r) => r.userId?.displayName || '' },
        { key: 'action', label: t('cols.action') },
        { key: 'targetType', label: t('cols.target') },
        { key: 'details', label: t('cols.details') },
        { key: 'ipAddress', label: 'IP' },
      ]);
    } catch (e) {
      console.error(e);
    } finally {
      setExporting(false);
    }
  };

  const startIdx = useMemo(() => (total === 0 ? 0 : (page - 1) * pageSize + 1), [page, pageSize, total]);
  const endIdx = useMemo(() => Math.min(page * pageSize, total), [page, pageSize, total]);

  return (
    <AppLayout>
      <Container fluid className="py-4">
        <div className="d-flex align-items-center justify-content-between mb-3 flex-wrap gap-2">
          <div className="d-flex align-items-center gap-2">
            <FiFileText className="fs-4 text-primary" />
            <h4 className="mb-0">{t('audit.title')}</h4>
            <LivePill color="violet" text="LIVE" />
          </div>
          <div className="d-flex gap-2">
            <Button variant="outline-secondary" size="sm" onClick={load} disabled={loading}>
              <FiRefreshCcw className="me-1" /> {t('audit.refresh')}
            </Button>
            <Button variant="primary" size="sm" onClick={exportCsv} disabled={exporting || total === 0}>
              <FiDownload className="me-1" /> {t('audit.exportCsv')} ({total})
            </Button>
          </div>
        </div>

        <Card className="mb-3">
          <Card.Body>
            <Row className="g-2 align-items-end">
              <Col md={3}>
                <Form.Label className="small text-muted"><FiFilter /> {t('audit.action')}</Form.Label>
                <Form.Select size="sm" value={filters.action} onChange={(e) => setFilters({ ...filters, action: e.target.value })}>
                  <option value="">{t('audit.allActions')}</option>
                  {actions.map((a) => <option key={a} value={a}>{a}</option>)}
                </Form.Select>
              </Col>
              <Col md={2}>
                <Form.Label className="small text-muted">{t('audit.target')}</Form.Label>
                <Form.Select size="sm" value={filters.targetType} onChange={(e) => setFilters({ ...filters, targetType: e.target.value })}>
                  <option value="">{t('audit.allTargets')}</option>
                  <option value="auth">auth</option>
                  <option value="user">user</option>
                  <option value="service">service</option>
                  <option value="account">account</option>
                  <option value="request">request</option>
                </Form.Select>
              </Col>
              <Col md={2}>
                <Form.Label className="small text-muted">{t('audit.fromDate')}</Form.Label>
                <Form.Control type="date" size="sm" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
              </Col>
              <Col md={2}>
                <Form.Label className="small text-muted">{t('audit.toDate')}</Form.Label>
                <Form.Control type="date" size="sm" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
              </Col>
              <Col md={3}>
                <Form.Label className="small text-muted">{t('audit.search')}</Form.Label>
                <Form.Control size="sm" placeholder={t('audit.searchPh')} value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
              </Col>
            </Row>
          </Card.Body>
        </Card>

        <Card>
          <Card.Body className="p-0">
            {loading ? (
              <div className="text-center p-5"><Spinner animation="border" /></div>
            ) : (
              <div className="table-responsive">
                <Table hover className="mb-0 align-middle">
                  <thead className="table-light">
                    <tr>
                      <th style={{ width: 160 }}>{t('audit.time')}</th>
                      <th>{t('audit.user')}</th>
                      <th style={{ width: 180 }}>{t('audit.action')}</th>
                      <th>{t('audit.details')}</th>
                      <th style={{ width: 120 }}>{t('audit.ip')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.length === 0 && (
                      <tr><td colSpan={5} className="text-center text-muted py-5">{t('audit.noRecords')}</td></tr>
                    )}
                    {logs.map((l) => (
                      <tr key={l._id}>
                        <td className="small text-nowrap">{fmt(l.createdAt)}</td>
                        <td>
                          <div className={`fw-semibold small ${l.userId?.role === 'admin' ? 'author-name--admin' : ''}`}>{l.userId?.displayName || '—'}</div>
                          <div className="text-muted small">{l.userId?.email || l.userId || ''}</div>
                        </td>
                        <td><Badge bg={ACTION_COLORS[l.action] || 'secondary'}>{t(`dashboard.actions.${l.action}`) !== `dashboard.actions.${l.action}` ? t(`dashboard.actions.${l.action}`) : l.action}</Badge></td>
                        <td className="small">{l.details}</td>
                        <td className="small text-muted">{l.ipAddress || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </Card.Body>

          {/* Server-side pagination footer */}
          <div className="acc-pager d-flex align-items-center justify-content-between flex-wrap gap-2 px-3 py-2 border-top">
            <div className="acc-pager__info small text-muted d-flex align-items-center gap-2">
              <span>{t('accounts.showing')} <b>{startIdx}</b>–<b>{endIdx}</b> {t('accounts.of')} <b>{total}</b> {t('accounts.results')}</span>
              <span className="text-muted">·</span>
              <span className="d-inline-flex align-items-center gap-1">
                {t('accounts.perPage') || 'Per page'}:
                <Form.Select
                  size="sm"
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  style={{ width: 'auto', display: 'inline-block' }}
                >
                  {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
                </Form.Select>
              </span>
            </div>
            <div className="acc-pager__nav d-flex align-items-center gap-2">
              <Button size="sm" variant="outline-secondary" disabled={page <= 1 || loading} onClick={() => setPage(1)} title="1">
                <FiChevronsLeft />
              </Button>
              <Button size="sm" variant="outline-secondary" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                <FiChevronLeft /> {t('accounts.prev')}
              </Button>
              <span className="acc-pager__page small">{page} / {totalPages}</span>
              <Button size="sm" variant="outline-secondary" disabled={page >= totalPages || loading} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                {t('accounts.next')} <FiChevronRight />
              </Button>
              <Button size="sm" variant="outline-secondary" disabled={page >= totalPages || loading} onClick={() => setPage(totalPages)} title={String(totalPages)}>
                <FiChevronsRight />
              </Button>
            </div>
          </div>
        </Card>
      </Container>
    </AppLayout>
  );
};

export default AuditLogsPage;
