import { useEffect, useEffectEvent } from 'react';
import { useLocation } from 'react-router';

import { readTargets } from '@actual-app/core/shared/guapwise-targets';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';

import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { useUnassigned } from '#components/guapwise/useUnassigned';
import { useAccounts } from '#hooks/useAccounts';
import { useNotes } from '#hooks/useNotes';
import { useQuery } from '#hooks/useQuery';
import { SheetNameProvider } from '#hooks/useSheetName';
import { useSheetValue } from '#hooks/useSheetValue';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { useSelector } from '#redux';
import { envelopeBudget, uncategorizedCount } from '#spreadsheet/bindings';

import { doneByFacts, shouldOfferFirstMonth } from './firstMonth';
import type { FirstMonthStepId } from './firstMonth';
import { useFirstMonth } from './useFirstMonth';
import { parseGuidesRead } from './useGuidesRead';

/**
 * The date of the first transaction, null without any, undefined while it
 * loads.
 */
function useOldestTransaction(): string | null | undefined {
  const { data: oldest } = useQuery<{ date: string }>(
    () =>
      q('transactions')
        .select('date')
        .orderBy({ date: 'asc' })
        .limit(1)
        .options({ splits: 'none' }),
    [],
  );
  return oldest ? (oldest[0]?.date ?? null) : undefined;
}

/** Counts what is in the budget, for the steps that tick themselves. */
function useFacts() {
  const month = monthUtils.currentMonth();
  const { data: accounts } = useAccounts();
  const { data: transactions } = useQuery<{ count: number }>(
    () =>
      q('transactions')
        .filter({ starting_balance_flag: false })
        .select([{ count: { $count: '$id' } }]),
    [],
  );
  const { data: categorised } = useQuery<{ count: number }>(
    () =>
      q('transactions')
        .filter({ starting_balance_flag: false, category: { $ne: null } })
        .select([{ count: { $count: '$id' } }]),
    [],
  );
  const { data: schedules } = useQuery<{ count: number }>(
    () => q('schedules').select([{ count: { $count: '$id' } }]),
    [],
  );
  // Null while they load, which must not read as zero
  const uncategorised = useSheetValue(uncategorizedCount());
  const unassigned = useUnassigned();
  const assigned = useEnvelopeSheetValue(envelopeBudget.totalBudgeted);
  const moves = useNotes(`budget-moves-${month}`);
  const targets = useSelector(state => state.prefs.synced);
  const saved = Object.entries(targets)
    .filter(([key, value]) => key.startsWith('guapwise-target-') && value)
    .flatMap(([, value]) => readTargets(value ?? ''));

  if (!accounts || !transactions || !categorised || !schedules) {
    return null;
  }
  return {
    accounts: accounts.filter(account => !account.closed).length,
    transactions: transactions[0]?.count ?? 0,
    categorised: categorised[0]?.count ?? 0,
    uncategorised: uncategorised ?? null,
    unassigned: unassigned ?? null,
    assigned: Math.abs(assigned ?? 0),
    schedules: schedules[0]?.count ?? 0,
    targets: saved.length,
    datedTargets: saved.filter(target => target.due).length,
    hasMovedMoney: Boolean(moves?.trim()),
  };
}

/**
 * Offers the guided month to a new budget and ticks the steps that are
 * done. Mounted once, next to the screens. Counting everything in the budget
 * takes a while with years of data, so only a budget that is on its first
 * month does it.
 */
export function FirstMonthKeeper() {
  const { isForecast, state } = useFirstMonth();
  if (isForecast || state?.isFinished) {
    return null;
  }
  if (!state) {
    return <Offer />;
  }
  if (!state.path) {
    return null;
  }
  return (
    <SheetNameProvider
      name={monthUtils.sheetForMonth(monthUtils.currentMonth())}
    >
      <Ticker />
    </SheetNameProvider>
  );
}

function Offer() {
  const { update } = useFirstMonth();
  const oldestTransaction = useOldestTransaction();
  const [importCheck] = useSyncedPref('guapwise-import-check');

  const shouldOffer =
    oldestTransaction !== undefined &&
    shouldOfferFirstMonth({
      oldestTransaction,
      today: monthUtils.currentDay(),
      wasJustImported: Boolean(importCheck),
    });

  const offer = useEffectEvent(() => update({}));
  useEffect(() => {
    if (shouldOffer) {
      offer();
    }
  }, [shouldOffer]);

  return null;
}

function Ticker() {
  const { state, update } = useFirstMonth();
  const facts = useFacts();
  const [readPref] = useSyncedPref('guapwise-guide-read');
  const { pathname } = useLocation();

  const seen: FirstMonthStepId[] = facts
    ? [
        ...doneByFacts({ ...facts, read: parseGuidesRead(readPref) }),
        ...(pathname.startsWith('/reports') ? (['insights'] as const) : []),
      ]
    : [];
  const newlyDone = seen
    .filter(id => !state?.done.includes(id))
    .sort()
    .join(',');

  // Once done, always done: Unassigned at zero counts even after new pay
  const tick = useEffectEvent(() =>
    update({ done: [...new Set([...(state?.done ?? []), ...seen])] }),
  );
  useEffect(() => {
    if (newlyDone) {
      tick();
    }
  }, [newlyDone]);

  return null;
}
