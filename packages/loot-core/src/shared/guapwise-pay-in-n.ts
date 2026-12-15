// GuapWise: the money maths behind Pay in N (Pay in 3/4 purchases).
//
// A plan splits a purchase into N instalments. The first one is usually
// already paid (often it arrives from the bank); the rest become one
// schedule that stops by itself after the last instalment.
import * as d from 'date-fns';

import type { RecurConfig } from '#types/models';

import * as monthUtils from './months';

export const PAY_IN_N_EVERY = ['month', '2-weeks', '30-days'] as const;
export type PayInNEvery = (typeof PAY_IN_N_EVERY)[number];

export const PAY_IN_N_MIN = 2;
export const PAY_IN_N_MAX = 12;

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
    case 'month':
      return { ...base, frequency: 'monthly', interval: 1 };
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
