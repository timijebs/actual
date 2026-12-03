import { useSyncedPref } from '#hooks/useSyncedPref';

/**
 * Categories whose target is snoozed for one month, YNAB style. Stored as a
 * synced preference so the snooze follows the budget to every device.
 */
export function useSnoozed(month: string) {
  const [pref, setPref] = useSyncedPref(`guapwise-snoozed-${month}`);
  const ids = (pref ?? '').split(',').filter(Boolean);

  const toggle = (categoryId: string) => {
    const next = ids.includes(categoryId)
      ? ids.filter(id => id !== categoryId)
      : [...ids, categoryId];
    setPref(next.join(','));
  };

  return { ids, toggle };
}
