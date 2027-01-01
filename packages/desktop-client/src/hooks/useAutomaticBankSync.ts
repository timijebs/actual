import { useEffect, useEffectEvent, useRef } from 'react';

import { send } from '@actual-app/core/platform/client/connection';
import type { AccountEntity } from '@actual-app/core/types/models';

import { useSyncAndDownloadMutation } from '#accounts';
import { sync } from '#app/appSlice';
import { useForecast } from '#components/guapwise/forecast/forecastStore';
import { useAccounts } from '#hooks/useAccounts';
import { useLocalPref } from '#hooks/useLocalPref';
import { useMetadataPref } from '#hooks/useMetadataPref';
import { useOwnServerStatus } from '#hooks/useOwnServerStatus';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { useSyncServerStatus } from '#hooks/useSyncServerStatus';
import { syncQuietly } from '#hooks/useSyncStatus';
import { useDispatch } from '#redux';
import { getUserData } from '#users/usersSlice';

// How often we check whether a sync is due. A sync can only ever be late by up
// to one check, so this just needs to stay comfortably shorter than
// MIN_CUSTOM_INTERVAL_MINUTES below. Checking every minute keeps the timer
// cheap while staying well inside that.
const CHECK_INTERVAL_MS = 60 * 1000;

const MINUTE_MS = 60 * 1000;

/**
 * Shortest interval the custom interval control will produce. Banks rate-limit
 * how often accounts can be refreshed, and syncing more often than this mostly
 * burns that allowance without returning anything new.
 *
 * Lives here rather than with the control so it sits next to CHECK_INTERVAL_MS:
 * lowering it below that would make syncs land noticeably late.
 */
export const MIN_CUSTOM_INTERVAL_MINUTES = 15;

/**
 * GuapWise: syncs run this often while the app is open, until the user picks
 * another interval (or "Never") in Settings.
 */
export const DEFAULT_SYNC_INTERVAL_MINUTES = 15;

/**
 * GuapWise: coming back to the app syncs when the oldest sync is at least
 * this old, so switching between tabs does not ask the bank every time.
 */
const RETURN_MIN_GAP_MS = 5 * MINUTE_MS;

/**
 * GuapWise: a check that has not finished after this long is stuck, for
 * example because the computer went to sleep in the middle of it. It no
 * longer holds back the next one.
 */
const STUCK_CHECK_MS = 3 * MINUTE_MS;

/**
 * GuapWise: coming back to the app also fetches what changed elsewhere, such
 * as by the user's AI in the tab next to it. One return fires several events.
 */
const RETURN_BUDGET_SYNC_GAP_MS = 1000;

/**
 * GuapWise: with the app open on two devices, what is typed on one shows up
 * on the other within this long, without anyone touching it.
 */
const BUDGET_SYNC_INTERVAL_MS = 30 * 1000;

/** Moments when someone is back at the app, or the connection is. */
function onReturn(callback: () => void) {
  function onVisible() {
    if (document.visibilityState === 'visible') {
      callback();
    }
  }
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', callback);
  window.addEventListener('online', callback);
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', callback);
    window.removeEventListener('online', callback);
  };
}

/**
 * GuapWise: one failed connection, such as a laptop waking up before its
 * Wi-Fi does, marks the server as offline. Nothing used to check it again,
 * so automatic syncs stayed off until the user synced by hand. This asks the
 * server again until it answers.
 */
function useServerRecovery(
  serverStatus: ReturnType<typeof useSyncServerStatus>,
) {
  const dispatch = useDispatch();
  const isOffline = serverStatus === 'offline';

  useEffect(() => {
    if (!isOffline) {
      return;
    }
    function check() {
      void dispatch(getUserData());
    }
    const timer = setInterval(check, CHECK_INTERVAL_MS);
    const stopListening = onReturn(check);
    return () => {
      clearInterval(timer);
      stopListening();
    };
  }, [isOffline, dispatch]);
}

/** Keeps the budget in step with other devices, and with the user's AI. */
function useBudgetSync(isOnline: boolean) {
  const dispatch = useDispatch();
  const [cloudFileId] = useMetadataPref('cloudFileId');
  const wasOffline = useRef(false);

  useEffect(() => {
    if (!isOnline) {
      wasOffline.current = true;
      return;
    }
    let lastRun = 0;
    // A problem that needs an answer (sync was reset on another device, say)
    // is shown once, not every half minute
    let hasProblem = false;
    function run() {
      const now = Date.now();
      if (now - lastRun >= RETURN_BUDGET_SYNC_GAP_MS) {
        lastRun = now;
        hasProblem = false;
        void dispatch(sync());
      }
    }
    async function runQuietly() {
      const { error } = await syncQuietly(() => dispatch(sync()).unwrap());
      hasProblem = Boolean(error);
    }

    // What was changed without a connection goes out as soon as it is back
    if (wasOffline.current) {
      wasOffline.current = false;
      run();
    }

    const timer = setInterval(() => {
      if (
        cloudFileId &&
        !hasProblem &&
        document.visibilityState === 'visible'
      ) {
        runQuietly().catch(() => {
          hasProblem = true;
        });
      }
    }, BUDGET_SYNC_INTERVAL_MS);
    const stopListening = onReturn(run);
    return () => {
      clearInterval(timer);
      stopListening();
    };
  }, [isOnline, cloudFileId, dispatch]);
}

/** Converts the `bank-sync-interval` preference (in minutes) to milliseconds. */
export function parseBankSyncInterval(interval: string | undefined) {
  const minutes = parseInt(interval ?? '0', 10);
  return Number.isFinite(minutes) && minutes > 0 ? minutes * MINUTE_MS : 0;
}

type IsAutomaticSyncDueArgs = {
  now: number;
  intervalMs: number;
  /**
   * Epoch ms of the last automatic sync attempted by this device, including
   * one that got no further than syncing the budget.
   */
  lastAutomaticRun: number | undefined;
  accounts: AccountEntity[];
  /** Bank sync goes through the sync server, so it must be reachable. */
  isServerOnline: boolean;
};

/**
 * Decides whether an automatic bank sync should run right now.
 *
 * The *oldest* successful sync across linked accounts is the reference point,
 * so a single account being refreshed does not hold back the others.
 *
 * A sync covers every linked account rather than just the overdue ones, because
 * the underlying sync mutation takes one account or all of them and refuses to
 * run in parallel. So an account that synced recently can be swept along early
 * — bounded at one extra refresh per interval, which is the lesser problem.
 *
 * Because `last_sync` is synced between devices, manual syncs and syncs from
 * other devices still count, so several open devices don't multiply the number
 * of requests made to the bank.
 */
export function isAutomaticSyncDue({
  now,
  intervalMs,
  lastAutomaticRun,
  accounts,
  isServerOnline,
}: IsAutomaticSyncDueArgs) {
  if (intervalMs <= 0) {
    return false;
  }

  if (!isServerOnline) {
    return false;
  }

  const linkedAccounts = accounts.filter(
    ({ bank, closed, tombstone }) => !!bank && !closed && !tombstone,
  );

  if (linkedAccounts.length === 0) {
    return false;
  }

  // Don't retry immediately if the previous attempt failed — a failed sync
  // never updates `last_sync`, so without this an account that consistently
  // errors would be retried on every check.
  if (lastAutomaticRun != null && now - lastAutomaticRun < intervalMs) {
    return false;
  }

  // No zero seed here: an account that has never synced parses to 0, which is
  // already the oldest possible value and makes the sync due.
  const oldestSync = Math.min(
    ...linkedAccounts.map(
      ({ last_sync }) => parseInt(last_sync ?? '0', 10) || 0,
    ),
  );

  return now - oldestSync >= intervalMs;
}

/**
 * Periodically runs bank sync while the app is open, based on the
 * `bank-sync-interval` preference.
 */
export function useAutomaticBankSync() {
  const [interval] = useSyncedPref('bank-sync-interval');
  const [lastAutomaticRun, setLastAutomaticRun] = useLocalPref(
    'bankSync.lastAutomaticRun',
  );
  const { data: accounts = [] } = useAccounts();
  const syncAndDownload = useSyncAndDownloadMutation();
  const serverStatus = useSyncServerStatus();
  // Only somebody's own server has bank links
  const hasBankServer = useOwnServerStatus() === 'online';

  const intervalMs = parseBankSyncInterval(
    interval || String(DEFAULT_SYNC_INTERVAL_MINUTES),
  );

  const dispatch = useDispatch();
  // When the check that is running now started, or null
  const checkStartedAt = useRef<number | null>(null);
  const isForecast = useForecast().status.active;
  useServerRecovery(serverStatus);
  useBudgetSync(serverStatus === 'online' && !isForecast);

  // The logo of a bank that was just linked, or linked before we kept logos
  const linkedBanks = accounts
    .filter(account => account.account_sync_source === 'enableBanking')
    .map(account => account.bank)
    .sort()
    .join(' ');
  useEffect(() => {
    if (hasBankServer && !isForecast && linkedBanks !== '') {
      void send('guapwise/bank-logos');
    }
  }, [hasBankServer, isForecast, linkedBanks]);

  const maybeSync = useEffectEvent(async (gapMs: number = intervalMs) => {
    const now = Date.now();
    const isDue = (candidates: AccountEntity[]) =>
      isAutomaticSyncDue({
        now,
        intervalMs: gapMs,
        lastAutomaticRun,
        accounts: candidates,
        isServerOnline: hasBankServer,
      });

    const isChecking =
      checkStartedAt.current != null &&
      now - checkStartedAt.current < STUCK_CHECK_MS;
    // Bank data never goes into a forecast, so wait until it is closed
    if (isChecking || isForecast || !isDue(accounts)) {
      return;
    }

    // The local `last_sync` can be stale: the first check runs before the
    // budget syncs, and the mobile apps wake up with what they had when
    // suspended. Sync and re-check so another device's sync isn't repeated.
    checkStartedAt.current = now;
    try {
      const { error } = await dispatch(sync()).unwrap();
      if (error) {
        // A failed budget sync still counts as an attempt, so it is retried
        // once per interval rather than on every check. No connection does
        // not: the bank was never asked, so sync as soon as it is back.
        if (error.reason !== 'network-failure') {
          setLastAutomaticRun(now);
        }
        return;
      }

      if (!isDue(await send('accounts-get'))) {
        return;
      }

      setLastAutomaticRun(now);
      syncAndDownload.mutate({ silent: true });
    } catch {
      setLastAutomaticRun(now);
    } finally {
      if (checkStartedAt.current === now) {
        checkStartedAt.current = null;
      }
    }
  });

  // The accounts query starts out with an empty placeholder and the server
  // status is only known once the user data has loaded, so a check on mount
  // alone finds nothing to do. Re-check when these become ready rather than
  // waiting for the next timer tick: the mobile apps suspend the web view in
  // the background, so that tick may never come.
  const isReady = intervalMs > 0 && hasBankServer && accounts.length > 0;

  useEffect(() => {
    if (!isReady) {
      return;
    }

    void maybeSync();

    const timer = setInterval(() => void maybeSync(), CHECK_INTERVAL_MS);

    // Timers of a tab in the background run rarely, so sync as soon as the
    // user comes back instead of waiting for the next tick.
    const stopListening = onReturn(
      () => void maybeSync(Math.min(intervalMs, RETURN_MIN_GAP_MS)),
    );

    return () => {
      clearInterval(timer);
      stopListening();
    };
  }, [isReady, intervalMs]);
}
