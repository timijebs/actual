import { useEffect, useState } from 'react';

import { listen, send } from '@actual-app/core/platform/client/connection';
import type { Outlook } from '@actual-app/core/server/forecast/guapwise-outlook';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

/** What changes an account's balance, so the outlook must be read again. */
const OUTLOOK_TABLES = ['transactions', 'accounts', 'schedules', 'rules'];

/** Counts up whenever something the outlook depends on changes. */
function useOutlookVersion() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stopListening = listen('sync-event', event => {
      if (
        (event.type === 'success' || event.type === 'applied') &&
        event.tables.some(table => OUTLOOK_TABLES.includes(table))
      ) {
        // Changes often come in bursts
        clearTimeout(timer);
        timer = setTimeout(() => setVersion(current => current + 1), 150);
      }
    });
    return () => {
      clearTimeout(timer);
      stopListening();
    };
  }, []);
  return version;
}

/**
 * The balance outlook: each on-budget account, day by day, for the next
 * few months. Kept up to date as transactions, schedules and (in a
 * forecast) expected money change.
 */
export function useOutlook(
  months: number,
  accountIds?: string[] | null,
  everyday = false,
) {
  const version = useOutlookVersion();
  return useQuery<Outlook>({
    queryKey: [
      'guapwise-outlook',
      months,
      accountIds ? accountIds.join(',') : 'all',
      everyday,
      version,
    ],
    queryFn: () =>
      send('guapwise/outlook', {
        months,
        accountIds: accountIds ?? undefined,
        everyday,
      }),
    placeholderData: keepPreviousData,
  });
}
