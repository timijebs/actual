import { q } from '@actual-app/core/shared/query';

import { useQuery } from '#hooks/useQuery';

import { readHabits } from './payeeHabits';
import type { RecentRow } from './payeeHabits';

/** What each payee was last used with, the latest payee first. */
export function usePayeeHabits() {
  const { data } = useQuery<RecentRow>(
    () =>
      q('transactions')
        .filter({
          is_parent: false,
          tombstone: false,
          // A change in value is nobody you pay
          'account.offbudget': false,
        })
        .orderBy({ date: 'desc' })
        .limit(400)
        .select(['payee', 'category', 'account']),
    [],
  );
  return readHabits(data ?? []);
}
