import { useEffect, useState } from 'react';
import { accountsApi } from '../api/accounts';

export default function useDuplicateCheck(serviceId, identifier, excludeId) {
  const [state, setState] = useState({ checking: false, duplicate: false });
  useEffect(() => {
    const id = (identifier || '').trim().toLowerCase();
    if (!serviceId || !id) { setState({ checking: false, duplicate: false }); return; }
    let cancelled = false;
    setState(s => ({ ...s, checking: true }));
    const t = setTimeout(async () => {
      try {
        const r = await accountsApi.checkDuplicate(serviceId, id, excludeId);
        if (!cancelled) setState({ checking: false, duplicate: !!r.duplicate });
      } catch (_) { if (!cancelled) setState({ checking: false, duplicate: false }); }
    }, 400);
    return () => { cancelled = true; clearTimeout(t); };
  }, [serviceId, identifier, excludeId]);
  return state;
}
