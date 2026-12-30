import * as monthUtils from '@actual-app/core/shared/months';

import { useForecast } from '#components/guapwise/forecast/forecastStore';
import { useSyncedPref } from '#hooks/useSyncedPref';

import {
  firstMonthProgress,
  NEW_FIRST_MONTH,
  parseFirstMonth,
} from './firstMonth';
import type {
  FirstMonthPath,
  FirstMonthState,
  FirstMonthStepId,
} from './firstMonth';

/** The saved state of the guided month, and what can be done with it. */
export function useFirstMonth() {
  const [saved, save] = useSyncedPref('guapwise-guide-first-month');
  const state = parseFirstMonth(saved);
  const today = monthUtils.currentDay();
  // A forecast is a copy that is thrown away: nothing is kept in it
  const isForecast = useForecast().status.active;

  function update(change: Partial<FirstMonthState>) {
    if (!isForecast) {
      save(JSON.stringify({ ...(state ?? NEW_FIRST_MONTH), ...change }));
    }
  }

  return {
    state,
    isForecast,
    progress: state ? firstMonthProgress(state, today) : null,
    update,
    choose: (path: FirstMonthPath) =>
      update({
        path,
        startedAt: state?.startedAt ?? today,
        isHidden: false,
        isFinished: false,
      }),
    skip: (id: FirstMonthStepId) =>
      update({ skipped: [...(state?.skipped ?? []), id] }),
    restart: () => {
      if (!isForecast) {
        save(JSON.stringify(NEW_FIRST_MONTH));
      }
    },
  };
}
