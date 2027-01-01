/**
 * GuapWise: accounts kept in another currency than the budget.
 *
 * An account in another currency keeps its amounts exactly as typed (naira
 * stay naira). Wherever GuapWise adds money up, the amount is turned into
 * the budget's currency at that day's rate. Rates come from Frankfurter
 * (free, no sign-up, central-bank rates) and are saved in the budget file,
 * or an account can use a rate typed by hand.
 *
 * A rate is always "units of the account's currency for one unit of the
 * budget's currency", the way Frankfurter gives it with the budget's
 * currency as base (1 EUR = 1,491.71 NGN).
 */

import * as monthUtils from './months';

/** Synced pref per account: its currency (JSON, '' = budget currency). */
export const ACCOUNT_CURRENCY_PREF = 'guapwise-account-currency-';
/** Synced pref per currency code: the saved daily rates (JSON). */
export const FX_RATES_PREF = 'guapwise-fx-';

export type AccountCurrency = {
  code: string;
  /** A rate typed by hand; it replaces the fetched rates for this account. */
  rate: number | null;
  /**
   * Rates used before, oldest first: each one counts for the days before
   * `until` (null: the daily rates). A new rate never changes what older
   * payments were worth.
   */
  earlier?: Array<{ until: string; rate: number | null }>;
  /** The budget's currency a typed rate was given against. */
  base?: string;
};

export type FxTable = {
  /** Budget currency the rates are quoted against. */
  base: string;
  /** Day the rates were last fetched (YYYY-MM-DD). */
  fetched: string | null;
  /** Day (YYYY-MM-DD) to rate. Older days are weekly, recent ones daily. */
  rates: Record<string, number>;
};

function isPositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/**
 * An account's own currency, or null when it uses the budget's currency
 * (no setting, a broken setting, or the same code as the budget).
 */
export function readAccountCurrency(
  value: string | null | undefined,
  baseCode: string,
): AccountCurrency | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== 'object' || parsed == null) return null;
    const { code, rate, earlier, base } = parsed as Record<string, unknown>;
    if (typeof code !== 'string' || code === '' || code === baseCode) {
      return null;
    }
    // A rate typed while the budget had another currency means nothing now
    if (typeof base === 'string' && base !== baseCode) {
      return { code, rate: null };
    }
    const before = (Array.isArray(earlier) ? earlier : []).flatMap(
      (entry: { until?: unknown; rate?: unknown } | null) =>
        typeof entry?.until === 'string' &&
        monthUtils.isValidYearMonthDay(entry.until)
          ? [
              {
                until: entry.until,
                rate: isPositiveNumber(entry.rate) ? entry.rate : null,
              },
            ]
          : [],
    );
    return {
      code,
      rate: isPositiveNumber(rate) ? rate : null,
      ...(before.length > 0 ? { earlier: before } : {}),
      ...(typeof base === 'string' ? { base } : {}),
    };
  } catch {
    return null;
  }
}

export function serializeAccountCurrency(
  currency: AccountCurrency | null,
): string {
  return currency ? JSON.stringify(currency) : '';
}

/**
 * The setting with a new typed rate (null: back to the daily rates) that
 * counts from `day` on, so payments before it keep the rate they had.
 */
export function withRateFrom(
  current: AccountCurrency,
  rate: number | null,
  day: string,
  base: string,
): AccountCurrency {
  const kept = (current.earlier ?? []).filter(entry => entry.until < day);
  const sameDay = current.earlier?.find(entry => entry.until === day);
  const before = sameDay ? sameDay.rate : current.rate;
  const earlier =
    before === rate ? kept : [...kept, { until: day, rate: before }];
  return {
    code: current.code,
    rate,
    base,
    ...(earlier.length > 0 ? { earlier } : {}),
  };
}

export function emptyFxTable(base: string): FxTable {
  return { base, fetched: null, rates: {} };
}

/** Saved rates for one currency; empty when missing or for another base. */
export function readFxTable(
  value: string | null | undefined,
  base: string,
): FxTable {
  if (!value) return emptyFxTable(base);
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== 'object' || parsed == null) {
      return emptyFxTable(base);
    }
    const table = parsed as Partial<FxTable>;
    if (table.base !== base || typeof table.rates !== 'object') {
      return emptyFxTable(base);
    }
    const rates: Record<string, number> = {};
    for (const [day, rate] of Object.entries(table.rates ?? {})) {
      if (monthUtils.isValidYearMonthDay(day) && isPositiveNumber(rate)) {
        rates[day] = rate;
      }
    }
    return {
      base,
      fetched: typeof table.fetched === 'string' ? table.fetched : null,
      rates,
    };
  } catch {
    return emptyFxTable(base);
  }
}

export function serializeFxTable(table: FxTable): string {
  const rates: Record<string, number> = {};
  for (const day of Object.keys(table.rates).sort()) {
    rates[day] = table.rates[day];
  }
  return JSON.stringify({ ...table, rates });
}

/**
 * The rate for a day: the last one known on or before it (weekends and
 * holidays have none), or the first one after it for days before the
 * saved history begins. Null when there are no rates at all.
 */
export function rateOn(table: FxTable, day: string): number | null {
  const days = Object.keys(table.rates).sort();
  if (days.length === 0) return null;
  let low = 0;
  let high = days.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (days[middle] <= day) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return table.rates[days[found === -1 ? 0 : found]];
}

/** The rate an account uses on a day: its own typed rate, else the table. */
export function accountRateOn(
  currency: AccountCurrency,
  table: FxTable | null,
  day: string,
): number | null {
  const before = currency.earlier?.find(entry => day < entry.until);
  const own = before ? before.rate : currency.rate;
  if (own != null) return own;
  return table ? rateOn(table, day) : null;
}

/** An amount in the account's currency, in the budget's currency. */
export function toBase(amount: number, rate: number): number {
  return Math.round(amount / rate);
}

/** An amount in the budget's currency, in the account's currency. */
export function fromBase(amount: number, rate: number): number {
  return Math.round(amount * rate);
}

/**
 * Adds fetched rates to a table. A day that already has a rate keeps it:
 * payments of that day were counted with it, and must not change later.
 */
export function mergeRates(
  table: FxTable,
  rates: Record<string, number>,
  fetched: string,
): FxTable {
  return { ...table, fetched, rates: { ...rates, ...table.rates } };
}

/** Days kept day by day; anything older is kept weekly to stay small. */
export const DAILY_DAYS = 90;

/**
 * Which Frankfurter requests bring the table up to date, covering every
 * day from `from` to `today`. History older than three months is fetched
 * by week, the last three months day by day, and a table that already
 * covers `from` only fetches the days since it was last updated.
 */
export function ratesRequests(
  table: FxTable,
  code: string,
  from: string,
  today: string,
): string[] {
  const api = 'https://api.frankfurter.dev/v2/rates';
  const pair = `base=${table.base}&quotes=${code}`;
  const days = Object.keys(table.rates).sort();
  const covers = days.length > 0 && days[0] <= from;
  const dailyFrom = monthUtils.subDays(today, DAILY_DAYS);

  if (covers && table.fetched) {
    const since = monthUtils.subDays(table.fetched, 7);
    return [`${api}?from=${since}&to=${today}&${pair}`];
  }
  const requests: string[] = [];
  // A week early: weekends and holidays have no rate of their own
  const early = monthUtils.subDays(from, 7);
  if (from < dailyFrom) {
    requests.push(`${api}?from=${early}&to=${dailyFrom}&${pair}&group=week`);
  }
  const start = from < dailyFrom ? dailyFrom : early;
  requests.push(`${api}?from=${start}&to=${today}&${pair}`);
  return requests;
}

/** Rates for one currency out of Frankfurter's answer (a list of rates). */
export function parseRates(
  answer: unknown,
  base: string,
  code: string,
): Record<string, number> {
  const rates: Record<string, number> = {};
  const list = Array.isArray(answer) ? answer : [answer];
  for (const item of list) {
    if (typeof item !== 'object' || item == null) continue;
    const row = item as Record<string, unknown>;
    if (
      row.base === base &&
      row.quote === code &&
      typeof row.date === 'string' &&
      monthUtils.isValidYearMonthDay(row.date) &&
      isPositiveNumber(row.rate)
    ) {
      rates[row.date] = row.rate;
    }
  }
  return rates;
}

type FetchLike = (
  url: string,
) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/**
 * Brings a currency's rates up to date. Returns the new table, or null
 * when Frankfurter could not be reached or knows no rate for the pair.
 */
export async function fetchRates(
  fetchFn: FetchLike,
  table: FxTable,
  code: string,
  from: string,
  today: string,
): Promise<FxTable | null> {
  const rates: Record<string, number> = {};
  for (const url of ratesRequests(table, code, from, today)) {
    const response = await fetchFn(url);
    if (!response.ok) return null;
    Object.assign(rates, parseRates(await response.json(), table.base, code));
  }
  if (
    Object.keys(rates).length === 0 &&
    Object.keys(table.rates).length === 0
  ) {
    return null;
  }
  return mergeRates(table, rates, today);
}

/** Whether a table should be fetched again: not yet today, or too short. */
export function needsRefresh(
  table: FxTable,
  from: string,
  today: string,
): boolean {
  const days = Object.keys(table.rates).sort();
  if (days.length === 0 || days[0] > from) return true;
  return table.fetched !== today;
}

/**
 * Converts an amount between two currencies on a day, each given by its
 * rate against the budget's currency (1 for the budget's own currency).
 */
export function convertAmount(
  amount: number,
  fromRate: number,
  toRate: number,
): number {
  if (fromRate === toRate) return amount;
  return Math.round((amount / fromRate) * toRate);
}
