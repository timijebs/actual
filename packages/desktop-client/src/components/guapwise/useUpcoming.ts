import { useEffect, useMemo, useState } from 'react';

import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import {
  extractScheduleConds,
  getOccurrencesBetween,
  getScheduledAmount,
  scheduleIsRecurring,
} from '@actual-app/core/shared/schedules';
import type { ScheduleStatuses } from '@actual-app/core/shared/schedules';
import type { ScheduleEntity } from '@actual-app/core/types/models';

import { useSchedules } from '#hooks/useSchedules';
import { getShownScheduleName } from '#util/schedule-names';

import { useFx } from './useCurrency';
import { usePayInNMonth } from './usePayInNMonth';

/** One scheduled transaction still to come in a month. */
export type Upcoming = {
  id: string;
  date: string;
  payee: string | null;
  account: string | null;
  /** In integer cents; spending is negative. */
  amount: number;
  scheduleName: string | null;
  /** A Pay in N instalment still to pay (it may be late). */
  payInN?: {
    planId: string;
    shop: string;
    provider: string;
    n: number | null;
    count: number;
  };
};

/**
 * Like YNAB's upcoming transactions: every scheduled transaction from today
 * to the end of `month`, by the category it will land in. Categories come
 * from running each one through the budget's rules, just as when it posts.
 */
export function useUpcoming(month: string) {
  const query = useMemo(
    () => q('schedules').filter({ completed: false }).select('*'),
    [],
  );
  const { schedules, statuses, isLoading } = useSchedules({ query });
  const payInN = usePayInNMonth(month);
  const fx = useFx();
  const [byCategory, setByCategory] = useState<Map<string, Upcoming[]>>(
    () => new Map(),
  );

  // Pay in N plans come from their instalments, not their schedules.
  const occurrences = useMemo(
    () =>
      isLoading
        ? []
        : occurrencesIn(
            schedules.filter(schedule => !payInN.planIds.has(schedule.id)),
            month,
            statuses,
          ),
    [isLoading, schedules, statuses, month, payInN.planIds],
  );

  useEffect(() => {
    let isCurrent = true;
    const ruled =
      occurrences.length > 0
        ? send('guapwise/rules-run-many', {
            transactions: occurrences.map(({ schedule, date }) => ({
              id: `upcoming/${schedule.id}/${date}`,
              payee: schedule._payee,
              account: schedule._account,
              amount: getScheduledAmount(schedule._amount),
              date,
              schedule: schedule.id,
            })),
          })
        : Promise.resolve([]);
    void ruled.then(transactions => {
      if (!isCurrent) return;
      const results = occurrences.map((occurrence, i) => ({
        ...occurrence,
        transaction: transactions[i],
      }));
      const next = new Map<string, Upcoming[]>();
      for (const { schedule, date, transaction } of results) {
        const category = transaction?.category;
        if (!category) continue;
        const list = next.get(category) ?? [];
        list.push({
          id: `${schedule.id}/${date}`,
          date: transaction.date ?? date,
          payee: transaction.payee ?? null,
          account: transaction.account ?? null,
          amount: transaction.amount ?? 0,
          scheduleName: getShownScheduleName(schedule.name),
        });
        next.set(category, list);
      }
      for (const [category, instalments] of payInN.byCategory) {
        const list = next.get(category) ?? [];
        for (const item of instalments.items) {
          if (item.paid) continue;
          list.push({
            id: `payinn/${item.planId}/${item.n ?? item.date}`,
            date: item.date,
            payee: null,
            account: null,
            amount: -item.amount,
            scheduleName: null,
            payInN: {
              planId: item.planId,
              shop: item.shop,
              provider: item.provider,
              n: item.n,
              count: item.count,
            },
          });
        }
        if (list.length > 0) next.set(category, list);
      }
      for (const list of next.values()) {
        list.sort((a, b) => a.date.localeCompare(b.date));
      }
      setByCategory(next);
    });
    return () => {
      isCurrent = false;
    };
  }, [occurrences, payInN.byCategory]);

  // Bills from an account in another currency count in the budget's
  if (fx.foreign.size === 0) return byCategory;
  return new Map(
    [...byCategory].map(([category, list]) => [
      category,
      list.map(item =>
        item.account
          ? { ...item, amount: fx.toBase(item.account, item.amount) }
          : item,
      ),
    ]),
  );
}

/** Each schedule's dates from today (or the month's start) to its end. */
export function occurrencesIn(
  schedules: readonly ScheduleEntity[],
  month: string,
  statuses: ScheduleStatuses,
) {
  const today = monthUtils.currentDay();
  const monthStart = monthUtils.firstDayOfMonth(month);
  const start = today > monthStart ? today : monthStart;
  const end = monthUtils.lastDayOfMonth(month);
  if (start > end) return [];
  const endExclusive = monthUtils.addDays(end, 1);

  return schedules.flatMap(schedule => {
    const { date: dateCond } = extractScheduleConds(schedule._conditions);
    const dates = new Set<string>();
    // A bill paid today, or a day or two early, keeps its date for now
    const isPaid = statuses.get(schedule.id) === 'paid';
    if (!isPaid && schedule.next_date >= start && schedule.next_date <= end) {
      dates.add(schedule.next_date);
    }
    if (dateCond && scheduleIsRecurring(dateCond)) {
      for (const date of getOccurrencesBetween(dateCond, start, endExclusive)) {
        // Nothing before the schedule's next date is still to come.
        if (isPaid ? date > schedule.next_date : date >= schedule.next_date) {
          dates.add(date);
        }
      }
    }
    return [...dates].map(date => ({ schedule, date }));
  });
}
