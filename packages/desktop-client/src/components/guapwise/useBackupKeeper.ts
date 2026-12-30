import { useEffect } from 'react';

import { isElectron } from '@actual-app/core/shared/environment';

import { useForecast } from '#components/guapwise/forecast/forecastStore';
import { useMetadataPref } from '#hooks/useMetadataPref';

import { canUseFolder, noteBudgetSeen, saveCopyIfDue } from './backupRunner';

/** The budget the app shows when someone just wants to look around. */
export const DEMO_BUDGET_ID = '_demo-budget';

const FIRST_CHECK_MS = 20 * 1000;
const CHECK_EVERY_MS = 30 * 60 * 1000;

/**
 * Keeps the automatic backup folder up to date while GuapWise is open: a
 * check shortly after opening, then every half hour and whenever the tab
 * comes back into view. Nothing runs in a forecast, which is a pretend copy
 * of the budget.
 */
export function useBackupKeeper() {
  const [budgetId] = useMetadataPref('id');
  const [budgetName] = useMetadataPref('budgetName');
  const { status } = useForecast();
  const isForecast = status.active;

  useEffect(() => {
    if (!budgetId || budgetId === DEMO_BUDGET_ID || isElectron()) return;
    noteBudgetSeen(budgetId);
    if (isForecast || !canUseFolder()) return;

    const budget = { id: budgetId, name: budgetName };
    const check = () => void saveCopyIfDue(budget);
    const first = setTimeout(check, FIRST_CHECK_MS);
    const every = setInterval(check, CHECK_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(every);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [budgetId, budgetName, isForecast]);
}
