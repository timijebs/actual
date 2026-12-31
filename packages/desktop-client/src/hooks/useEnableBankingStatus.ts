import { useEffect, useState } from 'react';

import { send } from '@actual-app/core/platform/client/connection';

import { useOwnServerStatus } from './useOwnServerStatus';

export function useEnableBankingStatus() {
  const [configuredEnableBanking, setConfiguredEnableBanking] = useState<
    boolean | null
  >(null);
  const [isLoading, setIsLoading] = useState(true);
  const status = useOwnServerStatus();

  useEffect(() => {
    async function fetch() {
      setIsLoading(true);
      try {
        const results = await send('enablebanking-status');
        setConfiguredEnableBanking(results.configured || false);
      } catch {
        setConfiguredEnableBanking(false);
      } finally {
        setIsLoading(false);
      }
    }

    if (status === 'online') {
      void fetch();
    }
  }, [status]);

  return {
    configuredEnableBanking,
    isLoading,
  };
}
