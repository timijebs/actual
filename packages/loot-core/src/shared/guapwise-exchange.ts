/**
 * GuapWise: what exchange rates add to, or take from, Unassigned.
 *
 * A payment in another currency counts at the rate of its own day, for
 * good. So when rates move, the money still in the account is worth more or
 * less than the budget thinks. That difference is counted once a week, on
 * Mondays (or on a day the person asks for it), as one amount per month in
 * Unassigned. Categories never change by themselves.
 *
 * It is worked out from the payments and the saved rates, never stored, so
 * every device gets the same number and undoing a payment undoes it too.
 */
import * as monthUtils from './months';

/** Synced pref per month: the day rates were counted by hand (YYYY-MM-DD). */
export const FX_COUNTED_PREF = 'guapwise-fx-counted-';

/** From this share of the money in other currencies on, say so at once. */
export const BIG_MOVE = 0.05;

export type ExchangeEntry = {
  account: string;
  /** YYYY-MM-DD */
  date: string;
  /** In the account's own currency. */
  amount: number;
  /** In the budget's currency, at that day's rate. */
  value: number;
  /**
   * The other half of a transfer inside the budget, in the budget's
   * currency; `counted` when that half is an entry here as well.
   */
  other?: { date: string; value: number; counted: boolean };
};

/** An account's amount in the budget's currency on a day. */
export type WorthOn = (account: string, amount: number, day: string) => number;

/** The Monday on or before a day. */
export function mondayOnOrBefore(day: string): string {
  const weekday = monthUtils.parseDate(day).getDay();
  return monthUtils.subDays(day, (weekday + 6) % 7);
}

/** The last day rates were counted in a month, as seen from today. */
export function countedUntil(
  month: string,
  today: string,
  countedByHand?: string | null,
): string {
  const monthEnd = monthUtils.lastDayOfMonth(month);
  const end = today < monthEnd ? today : monthEnd;
  const monday = mondayOnOrBefore(end);
  return countedByHand && countedByHand > monday && countedByHand <= end
    ? countedByHand
    : monday;
}

/**
 * How much more (or less) each account's money is worth on a day than what
 * its payments up to then were counted for.
 */
export function gapsOn(
  entries: ExchangeEntry[],
  day: string,
  worthOn: WorthOn,
): Map<string, { balance: number; gap: number; worth: number }> {
  const sums = new Map<string, { balance: number; value: number }>();
  for (const entry of entries) {
    if (entry.date > day) continue;
    const sum = sums.get(entry.account) ?? { balance: 0, value: 0 };
    sum.balance += entry.amount;
    sum.value += entry.value;
    sums.set(entry.account, sum);
  }
  return new Map(
    [...sums].map(([account, { balance, value }]) => {
      const worth = worthOn(account, balance, day);
      return [account, { balance, worth, gap: worth - value }];
    }),
  );
}

const totalGap = (gaps: ReturnType<typeof gapsOn>) =>
  [...gaps.values()].reduce((sum, { gap }) => sum + gap, 0);

/**
 * What a transfer between two currencies lost or gained: what left and what
 * arrived are both real amounts, and rarely worth the same. Counted when
 * both halves are there, in the month of the later one.
 */
function transferDifferences(entries: ExchangeEntry[]): Map<string, number> {
  const months = new Map<string, number>();
  for (const { date, value, other } of entries) {
    if (!other) continue;
    const month = monthUtils.monthFromDate(
      date > other.date ? date : other.date,
    );
    months.set(
      month,
      (months.get(month) ?? 0) + value + (other.counted ? 0 : other.value),
    );
  }
  return months;
}

/**
 * The amount exchange rates add to Unassigned in each month. `months` is in
 * order; months after today's only hold transfers already dated there.
 */
export function exchangeByMonth({
  entries,
  months,
  today,
  countedByHand,
  worthOn,
}: {
  entries: ExchangeEntry[];
  months: string[];
  today: string;
  countedByHand: (month: string) => string | null | undefined;
  worthOn: WorthOn;
}): Map<string, number> {
  const transfers = transferDifferences(entries);
  const result = new Map<string, number>();
  const firstMonth = entries.reduce<string | null>((first, { date }) => {
    const month = monthUtils.monthFromDate(date);
    return first == null || month < first ? month : first;
  }, null);
  const thisMonth = monthUtils.monthFromDate(today);
  let before = 0;
  for (const month of months) {
    let amount = transfers.get(month) ?? 0;
    if (firstMonth != null && month >= firstMonth && month <= thisMonth) {
      const gap = totalGap(
        gapsOn(
          entries,
          countedUntil(month, today, countedByHand(month)),
          worthOn,
        ),
      );
      amount += gap - before;
      before = gap;
    }
    result.set(month, amount);
  }
  return result;
}
