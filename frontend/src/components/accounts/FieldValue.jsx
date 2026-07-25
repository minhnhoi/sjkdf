import React, { useState, useMemo, useEffect } from 'react';
import { Button, Spinner } from 'react-bootstrap';
import { FiEye, FiEyeOff, FiLock, FiUnlock } from 'react-icons/fi';
import MaskedText from '../common/MaskedText';
import { useLanguage } from '../../context/LanguageContext';
import api from '../../api/axios';

/**
 * Client-side masker: matches backend maskUtils behavior.
 * - Password → '••••••••'
 * - Email / values with '@' → keep first 3 chars of local part + '*' rest, full domain visible
 * - Other → first 3 chars + '****'
 */
const maskForDisplay = (value, fieldType) => {
  if (value === null || value === undefined || value === '') return '';
  const str = String(value);
  if (fieldType === 'password') return '••••••••';

  if (str.includes('@')) {
    const [local, domain] = str.split('@');
    const maskedLocal = local.length <= 3
      ? (local[0] || '') + '*'.repeat(Math.max(0, local.length - 1))
      : local.substring(0, 3) + '*'.repeat(Math.max(1, local.length - 3));
    return `${maskedLocal}@${domain || ''}`;
  }

  if (str.length <= 3) return (str[0] || '') + '*'.repeat(Math.max(0, str.length - 1));
  return str.substring(0, 3) + '****';
};

const FieldValue = ({
  accountId, fieldKey, fieldLabel, fieldType,
  initialValue, isDecrypted, isPending,
  onRequestAccess, onCopySuccess,
}) => {
  const { t } = useLanguage();

  // If backend already decrypted (admin or approved user), initialValue IS plaintext.
  const [plainValue, setPlainValue] = useState(isDecrypted ? initialValue : null);
  const [revealed, setRevealed] = useState(false);
  const [loading, setLoading] = useState(false);

  // Keep plainValue in sync when props change (e.g. after approval/refetch).
  useEffect(() => {
    if (isDecrypted) setPlainValue(initialValue);
    else { setPlainValue(null); setRevealed(false); }
  }, [isDecrypted, initialValue]);

  const displayValue = useMemo(() => {
    if (revealed && plainValue !== null && plainValue !== undefined) return plainValue;
    if (isDecrypted && plainValue !== null && plainValue !== undefined) {
      return maskForDisplay(plainValue, fieldType);
    }
    return initialValue;
  }, [revealed, plainValue, isDecrypted, initialValue, fieldType]);

  const handleToggle = async () => {
    if (revealed) { setRevealed(false); return; }
    if (plainValue !== null && plainValue !== undefined) { setRevealed(true); return; }
    setLoading(true);
    try {
      const response = await api.get(`/accounts/${accountId}/field/${fieldKey}`);
      if (response.data.success) {
        setPlainValue(response.data.value);
        setRevealed(true);
      }
    } catch (err) {
      if (err.response?.status === 403) {
        onRequestAccess && onRequestAccess(fieldKey, fieldLabel);
      }
    } finally { setLoading(false); }
  };

  const handleRequest = () => onRequestAccess && onRequestAccess(fieldKey, fieldLabel);

  // The user already has permission (backend flagged it) → show reveal/hide.
  const canReveal = isDecrypted;

  return (
    <div className="field-value-row d-flex align-items-center gap-2 mb-2">
      <div className="field-value-row__text flex-grow-1 min-w-0">
        <MaskedText
          value={displayValue}
          isDecrypted={revealed}
          onCopySuccess={onCopySuccess}
        />
      </div>

      {loading ? (
        <Button variant="light" disabled size="sm" className="field-value-row__control p-2 border">
          <Spinner animation="border" size="sm" variant="primary" />
        </Button>
      ) : canReveal ? (
        <Button
          variant="light" size="sm" onClick={handleToggle}
          className={`field-value-row__control p-2 border hover-glow ${revealed ? 'text-primary' : 'text-success'}`}
          title={revealed ? (t('accounts.hide') || 'Ẩn') : (t('accounts.show') || 'Hiện')}
        >
          {revealed ? <FiEye /> : <FiUnlock />}
        </Button>
      ) : isPending ? (
        <Button
          variant="warning" size="sm" disabled
          className="field-value-row__control p-2 text-white border-0"
          title={t('accounts.pendingApproval')}
        >
          <FiLock />
        </Button>
      ) : (
        <Button
          variant="light" size="sm" onClick={handleRequest}
          className="field-value-row__control p-2 border text-secondary hover-glow"
          title={t('accounts.requestAccess')}
        >
          <FiEyeOff />
        </Button>
      )}
    </div>
  );
};

export default FieldValue;
