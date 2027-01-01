import type { Outlook } from '@actual-app/core/server/forecast/guapwise-outlook';
import {
  isTargetActive,
  nextDueDate,
  targetForMonth,
} from '@actual-app/core/shared/guapwise-targets';
import type { GwTarget } from '@actual-app/core/shared/guapwise-targets';
import * as monthUtils from '@actual-app/core/shared/months';

import { isExpectedAccount } from './outlookData';

export type CalendarChip = {
  key: string;
  /** A bill (money out), money coming in, or a target that falls due. */
  kind: 'bill' | 'income' | 'target';
  name: string;
  /** Integer cents; money out is negative. Targets: the amount aimed for. */
  amount: number;
  /** The schedule to open when clicked; null when there is none. */
  scheduleId: string | null;
};

export type CalendarDay = {
  date: string;
  /** False for the days of the weeks' edges that belong to other months. */
  isInMonth: boolean;
  isPast: boolean;
  isToday: boolean;
  chips: CalendarChip[];
  /**
   * The money left in the chosen accounts that evening, on days with
   * something on them inside the outlook; null otherwise.
   */
  evening: number | null;
  /** Accounts below zero that evening (expected money aside). */
  short: string[];
};

export type CategoryTargets = {
  categoryId: string;
  name: string;
  targets: readonly GwTarget[];
};

/** Every day of the weeks `month` touches; 0 starts them on Sunday. */
export function monthGrid(month: string, firstDay = 1): string[] {
  const first = monthUtils.firstDayOfMonth(month);
  const last = monthUtils.lastDayOfMonth(month);
  const placeInWeek = (day: string) =>
    (monthUtils.parseDate(day).getDay() - firstDay + 7) % 7;
  const lead = placeInWeek(first);
  const tail = 6 - placeInWeek(last);
  const days: string[] = [];
  let day = monthUtils.subDays(first, lead);
  const end = monthUtils.addDays(last, tail);
  while (day <= end) {
    days.push(day);
    day = monthUtils.addDays(day, 1);
  }
  return days;
}

/**
 * The days in `month` a target falls due: a monthly target's chosen day,
 * and the due date of yearly and dated targets. Weekly targets and
 * "by the end of the month" ones are left out: every week or every month
 * end would be crowded with them.
 */
export function targetDueDays(target: GwTarget, month: string): string[] {
  if (!isTargetActive(target, month)) return [];
  if (target.cadence === 'monthly') {
    if (target.day == null) return [];
    const lastDay = monthUtils.getDay(monthUtils.lastDayOfMonth(month));
    const day = Math.min(Math.max(1, target.day), lastDay);
    return [`${month}-${String(day).padStart(2, '0')}`];
  }
  if (target.cadence === 'yearly' || target.cadence === 'custom') {
    const due = nextDueDate(target, month);
    return due && monthUtils.monthFromDate(due) === month ? [due] : [];
  }
  return [];
}

/**
 * Whether a bill of about the same amount (a euro or 5% apart) is due
 * within a week of `date`: a target that saves for a scheduled bill is
 * already on the calendar.
 */
function hasMatchingBill(
  bills: ReadonlyArray<{ date: string; amount: number }>,
  date: string,
  amount: number,
) {
  const close = Math.max(100, Math.abs(amount) * 0.05);
  return bills.some(
    bill =>
      Math.abs(monthUtils.differenceInCalendarDays(bill.date, date)) <= 7 &&
      Math.abs(-bill.amount - amount) <= close,
  );
}

/** The outlook's balances at the end of `date`, if it covers that day. */
function balancesOn(
  outlook: Outlook,
  date: string,
): Record<string, number> | null {
  if (date < outlook.startDate || date > outlook.endDate) return null;
  let row = null;
  for (const each of outlook.rows) {
    if (each.date > date) break;
    row = each;
  }
  return row?.balances ?? null;
}

/**
 * The month as a calendar: each day's bills, money coming in and targets
 * that fall due, with the money left that evening. Transfers between two
 * of the chosen accounts cancel out and are left off.
 */
export function buildCalendar({
  outlook,
  month,
  accountIds,
  targets,
  pausedIds = [],
  today,
  firstDay,
}: {
  outlook: Outlook;
  month: string;
  /** The accounts chosen in Insights; null for all of them. */
  accountIds: string[] | null;
  targets: readonly CategoryTargets[];
  /** Categories whose target is paused in `month`: nothing falls due. */
  pausedIds?: readonly string[];
  today: string;
  /** The day weeks start on; 0 is Sunday. Left out: Monday. */
  firstDay?: number;
}): CalendarDay[][] {
  const scope = new Set(
    outlook.accounts
      .filter(account => !accountIds || accountIds.includes(account.id))
      .map(account => account.id),
  );
  const expectedIds = new Set(
    outlook.accounts
      .filter(account => isExpectedAccount(account))
      .map(account => account.id),
  );

  const chipsByDay = new Map<string, CalendarChip[]>();
  const add = (date: string, chip: CalendarChip) => {
    const list = chipsByDay.get(date) ?? [];
    list.push(chip);
    chipsByDay.set(date, list);
  };

  // Bills of other months too: a target due on the 31st can save for a bill
  // on the 1st.
  const bills: Array<{ date: string; amount: number }> = [];
  for (const row of outlook.rows) {
    // Moves of one schedule on one day, added up: a transfer between two
    // chosen accounts comes to zero.
    const bySchedule = new Map<
      string,
      { name: string; amount: number; scheduleId: string | null }
    >();
    row.moves.forEach((move, index) => {
      if (!move.accountId || !scope.has(move.accountId)) return;
      const isExpected = expectedIds.has(move.accountId);
      if (move.name == null) {
        // Money already entered: only the expected money of a forecast is
        // news on a calendar.
        if (!isExpected || move.amount === 0) return;
      }
      const key = move.scheduleId ?? `${move.accountId}-${index}`;
      const found = bySchedule.get(key);
      if (found) {
        found.amount += move.amount;
        return;
      }
      bySchedule.set(key, {
        name: move.name ?? '',
        amount: move.amount,
        scheduleId: isExpected ? null : (move.scheduleId ?? null),
      });
    });
    for (const [key, move] of bySchedule) {
      if (move.amount === 0) continue;
      if (move.amount < 0) bills.push({ date: row.date, amount: move.amount });
      if (monthUtils.monthFromDate(row.date) !== month) continue;
      add(row.date, {
        key: `${row.date}-${key}`,
        kind: move.amount < 0 ? 'bill' : 'income',
        name: move.name,
        amount: move.amount,
        scheduleId: move.scheduleId,
      });
    }
  }

  for (const category of targets) {
    if (pausedIds.includes(category.categoryId)) continue;
    const target = targetForMonth(category.targets, month);
    if (!target) continue;
    for (const date of targetDueDays(target, month)) {
      if (hasMatchingBill(bills, date, target.amount)) continue;
      add(date, {
        key: `${date}-target-${category.categoryId}`,
        kind: 'target',
        name: category.name,
        amount: target.amount,
        scheduleId: null,
      });
    }
  }

  const days = monthGrid(month, firstDay).map((date): CalendarDay => {
    const isInMonth = monthUtils.monthFromDate(date) === month;
    const chips = isInMonth ? (chipsByDay.get(date) ?? []) : [];
    // Bills first, biggest first; then money in; then targets.
    const order = { bill: 0, income: 1, target: 2 };
    chips.sort(
      (a, b) =>
        order[a.kind] - order[b.kind] ||
        Math.abs(b.amount) - Math.abs(a.amount),
    );
    const balances =
      chips.length > 0 && date >= today ? balancesOn(outlook, date) : null;
    let evening: number | null = null;
    const short: string[] = [];
    if (balances) {
      evening = 0;
      for (const account of outlook.accounts) {
        if (!scope.has(account.id)) continue;
        const balance = balances[account.id] ?? 0;
        evening += balance;
        if (balance < 0 && !expectedIds.has(account.id)) {
          short.push(account.name);
        }
      }
    }
    return {
      date,
      isInMonth,
      isPast: date < today,
      isToday: date === today,
      chips,
      evening,
      short,
    };
  });

  const weeks: CalendarDay[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  return weeks;
}
