import { useEffect, useState } from 'react';

import { listen } from '@actual-app/core/platform/client/connection';

import { useMetadataPref } from '#hooks/useMetadataPref';

export type SyncState = null | 'offline' | 'local' | 'disabled' | 'error';

let quietSyncs = 0;

/**
 * GuapWise: runs a sync nobody asked for without the "syncing" sign, which
 * would otherwise blink every half minute. Its outcome still shows.
 */
export async function syncQuietly<T>(run: () => Promise<T>): Promise<T> {
  quietSyncs++;
  try {
    return await run();
  } finally {
    quietSyncs--;
  }
}

type UseSyncStatusOpts = {
  syncingEndDelayMs?: number;
};

export function useSyncStatus({
  syncingEndDelayMs = 0,
}: UseSyncStatusOpts = {}): {
  isSyncing: boolean;
  syncState: SyncState;
} {
  const [cloudFileId] = useMetadataPref('cloudFileId');
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>(null);

  useEffect(() => {
    let endTimeout: ReturnType<typeof setTimeout> | null = null;

    const unlisten = listen('sync-event', event => {
      if (event.type === 'start' && quietSyncs > 0) {
        return;
      }
      if (event.type === 'start') {
        if (endTimeout) {
          clearTimeout(endTimeout);
          endTimeout = null;
        }
        setIsSyncing(true);
        setSyncState(null);
      } else if (syncingEndDelayMs > 0) {
        endTimeout = setTimeout(() => {
          setIsSyncing(false);
          endTimeout = null;
        }, syncingEndDelayMs);
      } else {
        setIsSyncing(false);
      }

      if (event.type === 'error') {
        if (event.subtype === 'network') {
          setSyncState('offline');
        } else if (!cloudFileId) {
          setSyncState('local');
        } else {
          setSyncState('error');
        }
      } else if (event.type === 'success') {
        setSyncState(event.syncDisabled ? 'disabled' : null);
      }
    });

    return () => {
      if (endTimeout) {
        clearTimeout(endTimeout);
      }
      unlisten();
    };
  }, [cloudFileId, syncingEndDelayMs]);

  return { isSyncing, syncState };
}
