import { useIsSharedServer } from '#components/ServerContext';

import { useSyncServerStatus } from './useSyncServerStatus';

/**
 * For what only somebody's own server does: bank links, live prices, AI,
 * passwords. The shared server counts as no server here.
 */
export function useOwnServerStatus() {
  const status = useSyncServerStatus();
  return useIsSharedServer() ? 'no-server' : status;
}
