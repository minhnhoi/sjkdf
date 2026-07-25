import React, { useEffect, useState } from 'react';
import { Container, Row, Col } from 'react-bootstrap';
import { FiInbox, FiUnlock, FiRefreshCcw } from 'react-icons/fi';
import AppLayout from '../components/layout/AppLayout';
import LoadingSpinner from '../components/common/LoadingSpinner';
import AccountCard from '../components/accounts/AccountCard';
import ToastNotification from '../components/common/ToastNotification';
import { accountsApi } from '../api/accounts';
import useRealtime from '../hooks/useRealtime';
import LivePill from '../components/common/LivePill';
import { useLanguage } from '../context/LanguageContext';

const MyVaultPage = () => {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState([]);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

  const load = async () => {
    setLoading(true);
    try {
      const r = await accountsApi.listMyClaims();
      setAccounts(r.accounts || []);
    } catch (_) {
      setToast({ show: true, message: t('toast.vaultLoadFailed'), type: 'danger' });
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  useRealtime({
    'claim:changed':    () => load(),
    'accounts:changed': () => load(),
  }, []);

  const release = async (id) => {
    try {
      await accountsApi.release(id);
      setToast({ show: true, message: t('toast.vaultReleaseSuccess'), type: 'success' });
      load();
    } catch (_) {
      setToast({ show: true, message: t('toast.vaultReleaseFailed'), type: 'danger' });
    }
  };

  return (
    <AppLayout>
      <Container fluid className="p-4">
        <div className="d-flex align-items-center justify-content-between mb-4">
          <div>
            <div className="d-flex align-items-center gap-2 mb-1">
              <h3 className="mb-0"><FiInbox/> {t('myVault.title')}</h3>
              <LivePill variant="indigo" />
            </div>
            <div className="text-muted small">{t('myVault.subtitle')}</div>
          </div>
          <button className="btn btn-outline-secondary btn-sm" onClick={load}><FiRefreshCcw/> {t('myVault.refresh')}</button>
        </div>

        {loading ? <LoadingSpinner/> : (
          accounts.length === 0 ? (
            <div className="vault-page__empty">
              <FiInbox size={48}/><div className="mt-2">{t('myVault.empty')}</div>
            </div>
          ) : (
            <div className="vault-page__grid">
              {accounts.map((acc, i) => (
                <div key={acc._id}>
                  <AccountCard
                    account={acc}
                    service={acc.serviceId && typeof acc.serviceId === 'object' ? acc.serviceId : null}
                    onEdit={() => {}} onDelete={() => {}}
                    onRequestAccess={() => {}}
                    onCopySuccess={() => setToast({ show: true, message: t('toast.copied'), type: 'success' })}
                    onAccountChanged={load}
                    index={i}
                  />
                  <div className="text-end mt-2">
                    <button className="btn btn-sm btn-outline-danger" onClick={() => release(acc._id)}>
                      <FiUnlock/> {t('myVault.release')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </Container>
      <ToastNotification show={toast.show} onClose={() => setToast({ ...toast, show: false })} message={toast.message} type={toast.type}/>
    </AppLayout>
  );
};

export default MyVaultPage;
