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
import type { ScheduleEntity } from '@actual-app/core/types/models';

import { useSchedules } from '#hooks/useSchedules';

/** One scheduled transaction still to come in a month. */
export type Upcoming = {
  id: string;
  date: string;
  payee: string | null;
  account: string | null;
  /** In integer cents; spending is negative. */
  amount: number;
  scheduleName: string | null;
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
  const { schedules, isLoading } = useSchedules({ query });
  const [byCategory, setByCategory] = useState<Map<string, Upcoming[]>>(
    () => new Map(),
  );

  const occurrences = useMemo(
    () => (isLoading ? [] : occurrencesIn(schedules, month)),
    [isLoading, schedules, month],
  );

  useEffect(() => {
    let isCurrent = true;
    if (occurrences.length === 0) {
      setByCategory(new Map());
      return;
    }
    void Promise.all(
      occurrences.map(({ schedule, date }) =>
        send('rules-run', {
          transaction: {
            id: `upcoming/${schedule.id}/${date}`,
            payee: schedule._payee,
            account: schedule._account,
            amount: getScheduledAmount(schedule._amount),
            date,
            schedule: schedule.id,
          },
        }).then(transaction => ({ schedule, date, transaction })),
      ),
    ).then(results => {
      if (!isCurrent) return;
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
          scheduleName: schedule.name ?? null,
        });
        next.set(category, list);
      }
      for (const list of next.values()) {
        list.sort((a, b) => a.date.localeCompare(b.date));
      }
      setByCategory(next);
    });
    return () => {
      isCurrent = false;
    };
  }, [occurrences]);

  return byCategory;
}

/** Each schedule's dates from today (or the month's start) to its end. */
function occurrencesIn(schedules: readonly ScheduleEntity[], month: string) {
  const today = monthUtils.currentDay();
  const monthStart = monthUtils.firstDayOfMonth(month);
  const start = today > monthStart ? today : monthStart;
  const end = monthUtils.lastDayOfMonth(month);
  if (start > end) return [];
  const endExclusive = monthUtils.addDays(end, 1);

  return schedules.flatMap(schedule => {
    const { date: dateCond } = extractScheduleConds(schedule._conditions);
    const dates = new Set<string>();
    if (schedule.next_date >= start && schedule.next_date <= end) {
      dates.add(schedule.next_date);
    }
    if (dateCond && scheduleIsRecurring(dateCond)) {
      for (const date of getOccurrencesBetween(dateCond, start, endExclusive)) {
        // Nothing before the schedule's next date is still to come.
        if (date >= schedule.next_date) dates.add(date);
      }
    }
    return [...dates].map(date => ({ schedule, date }));
  });
}
