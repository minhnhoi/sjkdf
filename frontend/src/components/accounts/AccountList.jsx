import React, { useMemo, useState } from 'react';
import { Form, Button } from 'react-bootstrap';
import {
  FiChevronsDown, FiChevronsUp, FiChevronLeft, FiChevronRight
} from 'react-icons/fi';
import AccountCard from './AccountCard';
import AccountProjects from './AccountProjects';
import EmptyState from '../common/EmptyState';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';

const PAGE_SIZES = [10, 25, 50, 100, 200];

/**
 * Dense, sortable, paginated list of credentials.
 * Optimised for services holding thousands of accounts.
 */
const AccountList = ({
  accounts, service, onEdit, onDelete,
  onRequestAccess, onCopySuccess, onAddClick,
  canManage: canManageProp,
}) => {
  const { t } = useLanguage();
  const { canUseProjects, isAdmin: isGlobalAdmin } = useAuth();
  const isAdmin = isGlobalAdmin || !!canManageProp;


  const [sortBy, setSortBy] = useState('label-asc');
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('all');
  const [openIds, setOpenIds] = useState(new Set());

  const sorted = useMemo(() => {
    const list = [...(accounts || [])].filter(a => statusFilter === 'all' ? true : a.status === statusFilter);
    switch (sortBy) {
      case 'label-desc':
        list.sort((a, b) => (b.label || '').localeCompare(a.label || ''));
        break;
      case 'status':
        list.sort((a, b) => (a.status || '').localeCompare(b.status || ''));
        break;
      case 'newest':
        list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        break;
      case 'oldest':
        list.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
        break;
      default:
        list.sort((a, b) => (a.label || '').localeCompare(b.label || ''));
    }
    return list;
  }, [accounts, sortBy, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paged = sorted.slice(startIdx, startIdx + pageSize);

  const toggleOne = (id) => {
    setOpenIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const expandAll = () => setOpenIds(new Set(paged.map(a => a._id)));
  const collapseAll = () => setOpenIds(new Set());

  if (!accounts || accounts.length === 0) {
    return (
      <EmptyState
        message={t('accounts.noAccounts')}
        buttonText={onAddClick ? t('accounts.addBtn') : null}
        onClick={onAddClick}
      />
    );
  }

  return (
    <div className="acc-list">
      {/* Toolbar */}
      <div className="acc-toolbar">
        <div className="acc-toolbar__stats">
          <span className="acc-toolbar__count">{sorted.length}</span>
          <span className="acc-toolbar__count-label">{t('accounts.credentials')}</span>
        </div>

        <div className="acc-toolbar__controls">
          <Form.Select
            size="sm"
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="acc-toolbar__select"
            aria-label={t('accounts.filterStatus')}
          >
            <option value="all">{t('common.filterAll')}</option>
            <option value="active">{t('accounts.active')}</option>
            <option value="inactive">{t('accounts.inactive')}</option>
            <option value="suspended">{t('accounts.suspended')}</option>
          </Form.Select>

          <Form.Select
            size="sm"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="acc-toolbar__select"
            aria-label={t('accounts.sortBy')}
          >
            <option value="label-asc">{t('accounts.sortLabel')}</option>
            <option value="label-desc">{t('accounts.sortLabelDesc')}</option>
            <option value="status">{t('accounts.sortStatus')}</option>
            <option value="newest">{t('accounts.sortNewest')}</option>
            <option value="oldest">{t('accounts.sortOldest')}</option>
          </Form.Select>

          <Form.Select
            size="sm"
            value={pageSize}
            onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
            className="acc-toolbar__select acc-toolbar__select--sm"
            aria-label={t('accounts.perPage')}
          >
            {PAGE_SIZES.map(sz => <option key={sz} value={sz}>{sz}/{t('accounts.perPage').toLowerCase()}</option>)}
          </Form.Select>

          <div className="acc-toolbar__divider" />

          <Button
            size="sm"
            variant="link"
            className="acc-toolbar__link"
            onClick={expandAll}
            title={t('accounts.expandAll')}
          >
            <FiChevronsDown /> <span className="d-none d-md-inline">{t('accounts.expandAll')}</span>
          </Button>
          <Button
            size="sm"
            variant="link"
            className="acc-toolbar__link"
            onClick={collapseAll}
            title={t('accounts.collapseAll')}
          >
            <FiChevronsUp /> <span className="d-none d-md-inline">{t('accounts.collapseAll')}</span>
          </Button>
        </div>
      </div>

      {/* List */}
      {paged.length === 0 ? (
        <div className="acc-list__empty">{t('accounts.noResults')}</div>
      ) : (
        <div className="acc-list__rows">
          {paged.map((account, i) => {
            const showProj = isAdmin || !!account.canUseProjects;
            return (
            <div className={`acc-pair ${showProj ? '' : 'is-solo'}`} key={account._id}>
              <div className="acc-pair__main">
                <AccountCard
                  account={account}
                  service={service}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onRequestAccess={(fk, fl) => onRequestAccess && onRequestAccess(fk, fl, account)}
                  onCopySuccess={onCopySuccess}
                  expanded={openIds.has(account._id)}
                  onToggleExpand={toggleOne}
                  index={i}
                  canManage={isAdmin}

                />
              </div>
              {showProj && (
                <aside className="acc-pair__side">
                  <AccountProjects account={account} expanded={openIds.has(account._id)} />
                </aside>
              )}
            </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {sorted.length > pageSize && (
        <div className="acc-pager">
          <div className="acc-pager__info">
            {t('accounts.showing')} <b>{startIdx + 1}</b>–<b>{Math.min(startIdx + pageSize, sorted.length)}</b>
            &nbsp;{t('accounts.of')} <b>{sorted.length}</b> {t('accounts.results')}
          </div>
          <div className="acc-pager__nav">
            <Button
              size="sm"
              variant="outline-secondary"
              disabled={safePage <= 1}
              onClick={() => setPage(p => Math.max(1, p - 1))}
            >
              <FiChevronLeft /> {t('accounts.prev')}
            </Button>
            <span className="acc-pager__page">{safePage} / {totalPages}</span>
            <Button
              size="sm"
              variant="outline-secondary"
              disabled={safePage >= totalPages}
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            >
              {t('accounts.next')} <FiChevronRight />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AccountList;
