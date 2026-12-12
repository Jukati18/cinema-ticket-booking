import { useEffect, useSyncExternalStore } from 'react';
import { accountSession, refreshAccount } from '../../lib/account-api';

export function useAccount({ restore = false } = {}) {
  const account = useSyncExternalStore(accountSession.subscribe, accountSession.getSnapshot);
  useEffect(() => {
    if (restore && account === undefined) refreshAccount().catch(() => {});
  }, [restore, account]);
  return account;
}
