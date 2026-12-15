import { useSyncExternalStore } from 'react';

import { send } from '@actual-app/core/platform/client/connection';
import type { ForecastStatus } from '@actual-app/core/server/forecast/guapwise-forecast';
import { useQueryClient } from '@tanstack/react-query';

import { useSpreadsheet } from '#hooks/useSpreadsheet';
import { loadPrefs } from '#prefs/prefsSlice';
import { useDispatch } from '#redux';

/**
 * Forecast mode, as the whole app sees it: whether a forecast is open,
 * the money expected in it, and an "epoch" that changes on every switch so
 * the screens reload from the budget the engine now works on.
 */
type ForecastStoreState = {
  status: ForecastStatus;
  epoch: number;
  /** A switch is running. */
  isSwitching: boolean;
};

const empty: ForecastStatus = {
  active: false,
  name: null,
  savedId: null,
  inflows: [],
  inflowTotal: 0,
  switchMs: null,
};

let current: ForecastStoreState = {
  status: empty,
  epoch: 0,
  isSwitching: false,
};
const listeners = new Set<() => void>();

function setState(next: Partial<ForecastStoreState>) {
  current = { ...current, ...next };
  // The whole app takes on the forecast colours while one is open
  if (typeof document !== 'undefined') {
    if (current.status.active) {
      document.documentElement.dataset.gwForecast = 'on';
    } else {
      delete document.documentElement.dataset.gwForecast;
    }
  }
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useForecast(): ForecastStoreState {
  return useSyncExternalStore(subscribe, () => current);
}

/** Puts in what the engine says after a change made in a forecast. */
export function setForecastStatus(status: ForecastStatus | { error: string }) {
  if ('active' in status) {
    setState({ status });
  }
}

/** Forgets any open forecast, for when the budget it belonged to closes. */
export function resetForecastStore() {
  if (current.status.active || current.isSwitching) {
    setState({ status: empty, isSwitching: false });
  }
}

export async function refreshForecastStatus() {
  setState({ status: await send('guapwise/forecast-status') });
}

/** Colours fade over this long when forecast mode switches. */
export const FORECAST_FADE_MS = 450;

function wait(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Switching forecast mode on or off. The screens stay where they are and
 * reload what they show from the budget the engine works on next.
 */
export function useForecastSwitch() {
  const queryClient = useQueryClient();
  const dispatch = useDispatch();
  const spreadsheet = useSpreadsheet();

  async function afterSwitch(status: ForecastStatus) {
    spreadsheet.clearCaches();
    await Promise.all([queryClient.invalidateQueries(), dispatch(loadPrefs())]);
    setState({ status, epoch: current.epoch + 1, isSwitching: false });
  }

  async function start(options: { savedId?: string; draft?: boolean } = {}) {
    if (current.isSwitching || current.status.active) {
      return;
    }
    setState({ isSwitching: true });
    document.documentElement.dataset.gwForecast = 'on';
    const [status] = await Promise.all([
      send('guapwise/forecast-start', options),
      // Lets the colours start to fade before the screens reload
      wait(120),
    ]);
    if ('error' in status) {
      setState({ isSwitching: false });
      return status;
    }
    await afterSwitch(status);
    return status;
  }

  async function stop(save: { name: string; notes?: string } | null) {
    if (current.isSwitching || !current.status.active) {
      return;
    }
    setState({ isSwitching: true });
    delete document.documentElement.dataset.gwForecast;
    const [result] = await Promise.all([
      send('guapwise/forecast-stop', { save }),
      wait(120),
    ]);
    await afterSwitch(empty);
    return result;
  }

  return { start, stop };
}
