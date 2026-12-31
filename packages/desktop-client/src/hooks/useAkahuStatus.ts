import { useEffect, useState } from 'react';

import { send } from '@actual-app/core/platform/client/connection';

import { useOwnServerStatus } from './useOwnServerStatus';

export function useAkahuStatus() {
  const [configuredAkahu, setConfiguredAkahu] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const status = useOwnServerStatus();

  useEffect(() => {
    async function fetch() {
      setIsLoading(true);

      const results = await send('akahu-status');

      setConfiguredAkahu(results.configured || false);
      setIsLoading(false);
    }

    if (status === 'online') {
      void fetch();
    }
  }, [status]);

  return {
    configuredAkahu,
    isLoading,
  };
}
