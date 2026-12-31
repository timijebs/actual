// GuapWise: the money maths behind Pay in N (Pay in 3/4 purchases).
//
// A plan splits a purchase into N instalments. The first one is usually
// already paid (often it arrives from the bank); the rest become one
// schedule that stops by itself after the last instalment.
import * as d from 'date-fns';

import type { RecurConfig } from '#types/models';

import { isSameName } from './guapwise-smart-sync';
import * as monthUtils from './months';

export const PAY_IN_N_EVERY = ['month', '2-weeks', '30-days'] as const;
export type PayInNEvery = (typeof PAY_IN_N_EVERY)[number];

/** Brand names, the same in every language. */
export const PAY_IN_N_PROVIDERS = ['Klarna', 'PayPal'];

export const PAY_IN_N_MIN = 2;
export const PAY_IN_N_MAX = 12;

/** The provider a bank's text names, e.g. "CB PAYPAL 23/08/26". */
export function payInNProvider(name: string | null | undefined) {
  const text = name?.toLowerCase();
  return PAY_IN_N_PROVIDERS.find(p => text?.includes(p.toLowerCase())) ?? null;
}

/**
 * Whether a payment to `other` can belong to the plan `picked` was paid for.
 * The amount alone says too little: groceries of about an instalment are not
 * one. Without a name on one side, only the amount and date decide.
 */
export function canBeSamePlan(
  picked: string | null | undefined,
  other: string | null | undefined,
): boolean {
  if (!picked || !other || isSameName(picked, other)) {
    return true;
  }
  const provider = payInNProvider(other);
  // The first payment may carry the shop's name, the next ones the provider's
  return provider != null && (payInNProvider(picked) ?? provider) === provider;
}

/** What GuapWise keeps about a plan, in the synced pref `guapwise-payinn-<scheduleId>`. */
export type PayInNPlan = {
  version: 1;
  shop: string;
  provider: string;
  /** The full price, in cents (positive). */
  total: number;
  count: number;
  every: PayInNEvery;
  /** Each instalment in cents (positive), first one first. */
  amounts: number[];
  /** Each instalment's due date, first one first. */
  dates: string[];
  bankAccount: string;
  payLaterAccount: string;
  category: string | null;
  /** The debt entry; none for an old plan converted with its debt already recorded. */
  purchaseId: string | null;
  firstPaymentId: string;
};

/** A plan and how far along it is. */
export type PayInNPlanStatus = {
  id: string;
  plan: PayInNPlan;
  /** Instalments paid so far, the first one included. */
  paidCount: number;
  paidAmount: number;
  leftAmount: number;
  nextDate: string | null;
  nextAmount: number | null;
  completed: boolean;
  /** Whether the plan's schedule is closed (it can lag behind the payments). */
  scheduleCompleted: boolean;
  scheduleNextDate: string | null;
};

/**
 * Splits `total` cents into `count` instalments. Payments already made (for
 * example the ones the bank already took, oldest first) are kept and the rest
 * is shared evenly; the leftover cents go on the first unpaid instalment.
 */
export function splitInstalments(
  total: number,
  count: number,
  paid?: number | number[],
): number[] {
  if (!Number.isInteger(total) || total <= 0) {
    throw new Error('The total must be a positive amount');
  }
  if (!Number.isInteger(count) || count < PAY_IN_N_MIN) {
    throw new Error('A plan needs at least two instalments');
  }
  const paidList = paid == null ? [] : Array.isArray(paid) ? paid : [paid];
  if (paidList.length >= count) {
    throw new Error('Leave at least one instalment still to pay');
  }
  const paidSum = paidList.reduce((sum, amount) => sum + amount, 0);
  if (paidList.some(amount => amount <= 0) || paidSum >= total) {
    throw new Error('The payments made must be less than the total');
  }
  return [
    ...paidList,
    ...shareEvenly(total - paidSum, count - paidList.length),
  ];
}

function shareEvenly(total: number, count: number): number[] {
  const base = Math.floor(total / count);
  const extra = total - base * count;
  return [base + extra, ...Array.from({ length: count - 1 }, () => base)];
}

/** `date` moved by `steps` instalments (negative steps go back). */
export function addStep(
  date: string,
  every: PayInNEvery,
  steps: number,
): string {
  const parsed = monthUtils.parseDate(date);
  switch (every) {
    case 'month':
      return monthUtils.dayFromDate(d.addMonths(parsed, steps));
    case '2-weeks':
      return monthUtils.dayFromDate(d.addWeeks(parsed, steps * 2));
    case '30-days':
      return monthUtils.dayFromDate(d.addDays(parsed, steps * 30));
    default:
      throw new Error(`Unknown frequency: ${String(every)}`);
  }
}

/** The due date of each instalment, starting with the first payment's date. */
export function instalmentDates(
  firstDate: string,
  count: number,
  every: PayInNEvery,
): string[] {
  return Array.from({ length: count }, (_, i) =>
    i === 0 ? firstDate : addStep(firstDate, every, i),
  );
}

/**
 * The schedule's date rule for the instalments still to pay: it starts on
 * the first unpaid due date (the second one, when only the first is paid)
 * and ends after the last one.
 */
export function laterInstalmentsRecurrence(
  firstDate: string,
  count: number,
  every: PayInNEvery,
  paidCount = 1,
): RecurConfig {
  const start = instalmentDates(firstDate, paidCount + 1, every)[paidCount];
  const base = {
    start,
    patterns: [],
    skipWeekend: false,
    weekendSolveMode: 'after' as const,
    endMode: 'after_n_occurrences' as const,
    endOccurrences: count - paidCount,
  };
  switch (every) {
    case 'month': {
      // Bought on the 31st: February is paid on the 28th, March on the 31st
      const day = monthUtils.getDay(firstDate);
      return {
        ...base,
        patterns: day > 28 ? [{ type: 'day', value: day }] : [],
        frequency: 'monthly',
        interval: 1,
      };
    }
    case '2-weeks':
      return { ...base, frequency: 'weekly', interval: 2 };
    case '30-days':
      return { ...base, frequency: 'daily', interval: 30 };
    default:
      throw new Error(`Unknown frequency: ${String(every)}`);
  }
}

/** Reads a saved plan, or null when the pref is empty or not a plan. */
export function readPayInNPlan(value: string | null | undefined) {
  if (!value) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      parsed != null &&
      typeof parsed === 'object' &&
      'version' in parsed &&
      parsed.version === 1
    ) {
      return parsed as PayInNPlan;
    }
  } catch {
    // Not a plan
  }
  return null;
}

/** The note written on every transaction of a plan, e.g. "Pay in 3 · Zalando · 1/3". */
export function payInNNote(
  plan: Pick<PayInNPlan, 'count' | 'shop'>,
  n?: number,
) {
  const base = `Pay in ${plan.count} · ${plan.shop}`;
  return n == null ? base : `${base} · ${n}/${plan.count}`;
}

/** One instalment of a plan, as it counts in a month. */
export type PayInNDue = {
  planId: string;
  shop: string;
  provider: string;
  /** Which instalment it is (1 = the first); null for a payment covering several. */
  n: number | null;
  count: number;
  /** The due date (unpaid) or the day it was paid. */
  date: string;
  /** In cents, positive. */
  amount: number;
  paid: boolean;
};

/** What a category's Pay in N plans cost in one month. */
export type PayInNMonth = {
  /** Paid in the month plus still to pay that is due in it, positive cents. */
  month: number;
  /** Still to pay in the month (late ones included), positive cents. */
  upcoming: number;
  items: PayInNDue[];
};

/** A payment made towards a plan: the first one or a later one. */
export type PayInNPayment = {
  planId: string;
  date: string;
  /** In cents, positive. */
  amount: number;
};

/**
 * Each category's Pay in N instalments in `month`. An instalment counts in
 * the month it is paid; one not paid yet counts in the month it is due, and
 * a late one keeps counting in the current month until it is paid. Past
 * months only show what was paid in them. The purchase itself (the debt on
 * "Pay later") never counts: only the instalments come out of the budget.
 */
export function payInNByCategory(
  statuses: readonly Omit<
    PayInNPlanStatus,
    'scheduleCompleted' | 'scheduleNextDate'
  >[],
  payments: readonly PayInNPayment[],
  month: string,
  today: string,
): Map<string, PayInNMonth> {
  const result = new Map<string, PayInNMonth>();
  const currentMonth = monthUtils.monthFromDate(today);
  const monthStart = monthUtils.firstDayOfMonth(month);
  const byPlan = new Map(statuses.map(status => [status.id, status]));
  const entryFor = (category: string) => {
    const entry = result.get(category) ?? { month: 0, upcoming: 0, items: [] };
    result.set(category, entry);
    return entry;
  };

  for (const payment of payments) {
    const status = byPlan.get(payment.planId);
    const category = status?.plan.category;
    if (!status || !category) continue;
    if (monthUtils.monthFromDate(payment.date) !== month) continue;
    const entry = entryFor(category);
    entry.month += payment.amount;
    entry.items.push({
      planId: status.id,
      shop: status.plan.shop,
      provider: status.plan.provider,
      n: null,
      count: status.plan.count,
      date: payment.date,
      amount: payment.amount,
      paid: true,
    });
  }

  if (month >= currentMonth) {
    for (const status of statuses) {
      const { plan } = status;
      if (status.completed || !plan.category) continue;
      let left = status.leftAmount;
      for (let i = status.paidCount; i < plan.count && left > 0; i++) {
        const isLast = i === plan.count - 1;
        const amount = isLast ? left : Math.min(left, plan.amounts[i] ?? left);
        left -= amount;
        const due = plan.dates[i];
        if (!due || amount <= 0) continue;
        const dueMonth = monthUtils.monthFromDate(due);
        const counts =
          dueMonth === month || (month === currentMonth && due < monthStart);
        if (!counts) continue;
        const entry = entryFor(plan.category);
        entry.month += amount;
        entry.upcoming += amount;
        entry.items.push({
          planId: status.id,
          shop: plan.shop,
          provider: plan.provider,
          n: i + 1,
          count: plan.count,
          date: due,
          amount,
          paid: false,
        });
      }
    }
  }

  for (const entry of result.values()) {
    entry.items.sort((a, b) => a.date.localeCompare(b.date));
  }
  return result;
}
