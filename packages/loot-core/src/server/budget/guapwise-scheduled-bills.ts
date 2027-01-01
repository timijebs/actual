// GuapWise: scheduled bills in the Budget's totals.
//
// A category with no target still knows what is coming: its scheduled
// transactions. The Budget's rows already turn gold when what's available
// won't cover the bills still to come this month; this works out the same
// numbers here, so Needs money and Quick fill ask for that gap, and What my
// month costs counts the month's bills. A category with a target leaves it
// to the target, so nothing is counted twice.
import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import {
  getPayInNMonth,
  getPayInNPlanIds,
} from '#server/schedules/guapwise-pay-in-n';
import {
  createRuleLookups,
  runRules,
} from '#server/transactions/transaction-rules';
import type { PayInNMonth } from '#shared/guapwise-pay-in-n';
import * as monthUtils from '#shared/months';
import { q } from '#shared/query';
import {
  extractScheduleConds,
  getHasTransactionsQuery,
  getOccurrencesBetween,
  getScheduledAmount,
  scheduleIsRecurring,
} from '#shared/schedules';
import type { ScheduleEntity } from '#types/models';

import { inBudgetCurrency } from './guapwise-exchange';
import { cachedForPlan } from './guapwise-plan-cache';

export type ScheduledBills = {
  /**
   * Still to come in the month, from today on, in integer cents: the same
   * as the Budget's upcoming transactions. Spending is negative.
   */
  upcoming: number;
  /** Every scheduled date in the month, paid or not. Spending is negative. */
  month: number;
};

/**
 * The schedules whose next date is already paid. That date stays the next
 * one until it has passed, also for a bill paid today or a day or two early.
 */
export async function getPaidScheduleIds(
  schedules: readonly ScheduleEntity[],
): Promise<Set<string>> {
  const { data } = await aqlQuery(getHasTransactionsQuery(schedules));
  return new Set(
    (data as Array<{ schedule: string }>).map(({ schedule }) => schedule),
  );
}

/**
 * Each category's scheduled transactions in `month`, by the category they
 * will land in: each one runs through the budget's rules, as when it posts.
 */
export async function getScheduledBills(
  month: string,
): Promise<Map<string, ScheduledBills>> {
  const bills = new Map<string, ScheduledBills>();
  const { data } = await aqlQuery(
    q('schedules').filter({ completed: false }).select('*'),
  );
  // Pay in N plans count from their own instalments, below.
  const planIds = await getPayInNPlanIds();
  const schedules = (data as ScheduleEntity[]).filter(
    schedule => !planIds.has(schedule.id),
  );

  const monthStart = monthUtils.firstDayOfMonth(month);
  const monthEnd = monthUtils.lastDayOfMonth(month);
  const today = monthUtils.currentDay();
  const upcomingFrom = today > monthStart ? today : monthStart;
  const accounts = new Map(
    (await db.getAccounts()).map(account => [account.id, account]),
  );

  const lookups = createRuleLookups();
  const paid = await getPaidScheduleIds(schedules);

  for (const schedule of schedules) {
    const dates = new Set<string>();
    if (schedule.next_date >= monthStart && schedule.next_date <= monthEnd) {
      dates.add(schedule.next_date);
    }
    const { date: dateCond } = extractScheduleConds(schedule._conditions);
    if (dateCond && scheduleIsRecurring(dateCond)) {
      for (const date of getOccurrencesBetween(
        dateCond,
        monthStart,
        monthUtils.addDays(monthEnd, 1),
      )) {
        dates.add(date);
      }
    }
    for (const date of dates) {
      const transaction = await runRules(
        {
          id: `upcoming/${schedule.id}/${date}`,
          payee: schedule._payee,
          account: schedule._account,
          amount: getScheduledAmount(schedule._amount),
          date,
          schedule: schedule.id,
        },
        accounts,
        lookups,
      );
      const category: unknown = transaction?.category;
      const typed: unknown = transaction?.amount;
      if (typeof category !== 'string' || typeof typed !== 'number') continue;
      const amount = inBudgetCurrency(
        schedule._account,
        typed,
        date < today ? date : today,
      );
      const entry = bills.get(category) ?? { upcoming: 0, month: 0 };
      entry.month += amount;
      // Like the Budget's rows: nothing before today, or before the
      // schedule's next date, is still to come, nor that date once paid.
      if (
        date >= upcomingFrom &&
        (paid.has(schedule.id)
          ? date > schedule.next_date
          : date >= schedule.next_date)
      ) {
        entry.upcoming += amount;
      }
      bills.set(category, entry);
    }
  }
  return bills;
}

/**
 * The scheduled bills of categories with no target, with each category's
 * Pay in N instalments added in, and the instalments on their own (a
 * category with a target adds them on top of it).
 */
export function getBillsAndPayInN(month: string): Promise<{
  bills: ReadonlyMap<string, ScheduledBills>;
  payInN: ReadonlyMap<string, PayInNMonth>;
}> {
  return cachedForPlan(`bills-${month}`, () => loadBillsAndPayInN(month));
}

async function loadBillsAndPayInN(month: string) {
  const bills = await getScheduledBills(month);
  const { byCategory } = await getPayInNMonth({ month });
  const payInN = new Map(Object.entries(byCategory));
  for (const [category, instalments] of payInN) {
    const entry = bills.get(category) ?? { upcoming: 0, month: 0 };
    entry.upcoming -= instalments.upcoming;
    entry.month -= instalments.month;
    bills.set(category, entry);
  }
  return { bills, payInN };
}

/**
 * What a category with no target asks for because of its bills: the
 * part of this month's upcoming bills that what's available won't cover.
 */
export function billsNeed(bills: ScheduledBills | undefined, balance: number) {
  if (!bills || bills.upcoming >= 0) return 0;
  return Math.max(0, -bills.upcoming - Math.max(0, balance));
}

/** The month's scheduled spending in a category, as a positive amount. */
export function billsCost(bills: ScheduledBills | undefined) {
  return bills ? Math.max(0, -bills.month) : 0;
}
