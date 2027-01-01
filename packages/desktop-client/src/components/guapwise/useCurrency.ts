import { useEffect } from 'react';

import { listen } from '@actual-app/core/platform/client/connection';
import {
  getCurrency,
  getDecimalPlaces,
} from '@actual-app/core/shared/currencies';
import type { Currency } from '@actual-app/core/shared/currencies';
import {
  ACCOUNT_CURRENCY_PREF,
  accountRateOn,
  fetchRates,
  FX_RATES_PREF,
  needsRefresh,
  rateOn,
  readAccountCurrency,
  readFxTable,
  serializeFxTable,
  toBase,
} from '@actual-app/core/shared/guapwise-currency';
import type {
  AccountCurrency,
  FxTable,
} from '@actual-app/core/shared/guapwise-currency';
import * as monthUtils from '@actual-app/core/shared/months';
import { q, Query } from '@actual-app/core/shared/query';
import { integerToCurrencyWithDecimal } from '@actual-app/core/shared/util';
import type { AccountEntity } from '@actual-app/core/types/models';

import { useAccountBalances } from '#hooks/useAccountBalances';
import { useAccounts } from '#hooks/useAccounts';
import { useFormat } from '#hooks/useFormat';
import { useQuery } from '#hooks/useQuery';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { saveSyncedPrefs } from '#prefs/prefsSlice';
import { aqlQuery } from '#queries/aqlQuery';
import { useDispatch, useSelector, useStore } from '#redux';

type SyncedPrefs = Record<string, string | undefined>;

/** The budget's own currency code ('' when none is set). */
export function useBaseCurrencyCode(): string {
  return useSelector(state => state.prefs.synced.defaultCurrencyCode) ?? '';
}

// Parsing a saved table on every row of a register would be wasteful, so
// the last parse of each saved value is kept.
const tableCache = new Map<string, { value: string; table: FxTable }>();

function tableFor(prefs: SyncedPrefs, code: string, base: string): FxTable {
  const value = prefs[`${FX_RATES_PREF}${code}`] ?? '';
  const key = `${base}:${code}`;
  const cached = tableCache.get(key);
  if (cached && cached.value === value) return cached.table;
  const table = readFxTable(value, base);
  tableCache.set(key, { value, table });
  return table;
}

function currenciesFrom(
  prefs: SyncedPrefs,
  base: string,
): Map<string, AccountCurrency> {
  const result = new Map<string, AccountCurrency>();
  if (!base) return result;
  for (const [key, value] of Object.entries(prefs)) {
    if (!key.startsWith(ACCOUNT_CURRENCY_PREF)) continue;
    const currency = readAccountCurrency(value, base);
    if (currency) {
      result.set(key.slice(ACCOUNT_CURRENCY_PREF.length), currency);
    }
  }
  return result;
}

export type Fx = {
  /** The budget's currency code ('' when none is set). */
  base: string;
  /** Accounts that hold another currency than the budget. */
  foreign: Map<string, AccountCurrency>;
  /** The account's own currency, or null for the budget's. */
  currencyOf: (accountId: string | null | undefined) => AccountCurrency | null;
  /** Units of the account's currency per unit of the budget's, on a day. */
  rateOn: (accountId: string, day?: string) => number | null;
  /** The same for a currency by its code, from the saved daily rates. */
  codeRateOn: (code: string, day?: string) => number | null;
  /**
   * An amount of the account in the budget's currency: unchanged for
   * accounts already in it, and nothing while no rate is known (better
   * missing than a thousand times off; the budget does the same).
   */
  toBase: (accountId: string, amount: number, day?: string) => number;
};

/** Everything needed to show accounts kept in other currencies. */
export function useFx(): Fx {
  const prefs = useSelector(state => state.prefs.synced) as SyncedPrefs;
  const base = prefs.defaultCurrencyCode ?? '';
  const foreign = currenciesFrom(prefs, base);

  const rateFor = (accountId: string, day?: string) => {
    const currency = foreign.get(accountId);
    if (!currency) return 1;
    return accountRateOn(
      currency,
      tableFor(prefs, currency.code, base),
      day ?? monthUtils.currentDay(),
    );
  };

  return {
    base,
    foreign,
    currencyOf: accountId =>
      accountId ? (foreign.get(accountId) ?? null) : null,
    rateOn: rateFor,
    codeRateOn: (code, day) =>
      code === base
        ? 1
        : rateOn(tableFor(prefs, code, base), day ?? monthUtils.currentDay()),
    toBase: (accountId, amount, day) => {
      if (!foreign.has(accountId)) return amount;
      const rate = rateFor(accountId, day);
      return rate == null ? 0 : toBase(amount, rate);
    },
  };
}

/** An amount written with a currency's own symbol, e.g. ₦1,250,000.00. */
export function formatIn(amount: number, code: string): string {
  const currency: Currency = getCurrency(code);
  // Cents stay in sight, also when a naira budget hides its own
  const number = integerToCurrencyWithDecimal(Math.abs(amount));
  const sign = amount < 0 ? '-' : '';
  if (!currency.symbol) return `${sign}${number} ${code}`;
  return currency.symbolFirst
    ? `${sign}${currency.symbol}${number}`
    : `${sign}${number}\u202F${currency.symbol}`;
}

/** Writes an account's amounts in the currency the account is kept in. */
export function useAccountFormat(
  accountId: string | null | undefined,
): (amount: number) => string {
  const format = useFormat();
  const code = useFx().currencyOf(accountId)?.code;
  return amount =>
    code ? formatIn(amount, code) : format(amount, 'financial');
}

/**
 * For typing an amount of an account: how it looks in the field, and whether
 * it has cents. A naira budget without kobo still takes 12.50 euros.
 */
export function useEditFormat(currencyCode?: string) {
  const format = useFormat();
  const [hideFraction] = useSyncedPref('hideFraction');
  if (currencyCode) {
    return {
      forEdit: (amount: number) => integerToCurrencyWithDecimal(amount),
      hasCents: getDecimalPlaces(currencyCode) !== 0,
    };
  }
  return {
    forEdit: format.forEdit,
    hasCents:
      String(hideFraction) !== 'true' && format.currency.decimalPlaces !== 0,
  };
}

/**
 * What the accounts kept in other currencies add on top of a plain sum of
 * amounts: each one's balance in the budget's currency, minus its balance
 * as stored. Added to an "all accounts" or group total, it makes the total
 * right without changing how the total is worked out.
 */
export function useFxAdjustment(
  include: (account: AccountEntity) => boolean,
): number {
  const fx = useFx();
  const { data: accounts = [] } = useAccounts();
  const ids = accounts
    .filter(account => fx.foreign.has(account.id) && include(account))
    .map(account => account.id);
  const balances = useAccountBalances(ids);
  let adjustment = 0;
  for (const id of ids) {
    const balance = balances[id] ?? 0;
    adjustment += fx.toBase(id, balance) - balance;
  }
  return adjustment;
}

/**
 * The same for any query that adds up transactions over several accounts,
 * such as the balances above "All accounts". Null adds nothing.
 */
export function useFxQueryAdjustment(
  query: Query | null,
  {
    atDayRates = false,
  }: {
    /** Each payment at its own day's rate, as the budget counts it. */
    atDayRates?: boolean;
  } = {},
): number {
  const fx = useFx();
  const ids = [...fx.foreign.keys()].sort();
  // As text, so the same question isn't asked again on every render.
  const key =
    query && ids.length > 0
      ? query
          .filter({ account: { $oneof: ids } })
          .groupBy('account')
          .select([
            'account',
            { amount: { $sum: '$amount' } },
            { counted: { $sum: { $budgetAmount: '$amount' } } },
          ])
          .serializeAsString()
      : null;
  const { data } = useQuery<{
    account: string;
    amount: number | null;
    counted: number | null;
  }>(() => (key ? new Query(JSON.parse(key)) : null), [key]);
  if (!key) return 0;
  let adjustment = 0;
  for (const { account, amount, counted } of data ?? []) {
    const inBase = atDayRates
      ? (counted ?? 0)
      : fx.toBase(account, amount ?? 0);
    adjustment += inBase - (amount ?? 0);
  }
  return adjustment;
}

/** The first day with a transaction in any of the accounts. */
async function firstDay(accountIds: string[]): Promise<string | null> {
  const { data } = await aqlQuery(
    q('transactions')
      .filter({ account: { $oneof: accountIds } })
      .options({ splits: 'none' })
      .orderBy({ date: 'asc' })
      .select(['date'])
      .limit(1),
  );
  const rows = data as { date: string }[];
  return rows[0]?.date ?? null;
}

// When each currency was last asked for, so that a failure isn't tried again
// on every render.
const attempted = new Map<string, number>();
const RETRY_AFTER = 20 * 60 * 1000;

/**
 * Brings the saved rates of a currency up to date for the given accounts,
 * from their first transaction to today. Returns the table, or null when
 * no rate is known (Frankfurter unreachable and nothing saved).
 */
export async function ensureRates({
  prefs,
  base,
  code,
  accountIds,
  save,
  force = false,
}: {
  prefs: SyncedPrefs;
  base: string;
  code: string;
  accountIds: string[];
  save: (key: string, value: string) => Promise<unknown>;
  force?: boolean;
}): Promise<FxTable | null> {
  const today = monthUtils.currentDay();
  const table = readFxTable(prefs[`${FX_RATES_PREF}${code}`], base);
  const first = accountIds.length > 0 ? await firstDay(accountIds) : null;
  // A payment dated ahead has no rate of its own yet
  const from = first && first < today ? first : today;
  const known = Object.keys(table.rates).length > 0 ? table : null;
  const key = `${base}:${code}:${today}:${from}`;
  if (!needsRefresh(table, from, today)) return table;
  if (!force && Date.now() - (attempted.get(key) ?? 0) < RETRY_AFTER) {
    return known;
  }
  attempted.set(key, Date.now());
  try {
    const fresh = await fetchRates(url => fetch(url), table, code, from, today);
    if (!fresh) return known;
    await save(`${FX_RATES_PREF}${code}`, serializeFxTable(fresh));
    return fresh;
  } catch {
    return known;
  }
}

/** A function that saves one synced pref, for ensureRates. */
export function useSavePref() {
  const dispatch = useDispatch();
  return (key: string, value: string) =>
    dispatch(saveSyncedPrefs({ prefs: { [key]: value } }));
}

/**
 * Keeps the rates of every currency in use up to date, once a day, also
 * while the app stays open for days. Mounted once, with the sidebar.
 */
export function useFxRatesKeeper() {
  const fx = useFx();
  const store = useStore();
  const save = useSavePref();
  const needed = new Map<string, string[]>();
  for (const [accountId, currency] of fx.foreign) {
    if (currency.rate != null) continue;
    needed.set(currency.code, [
      ...(needed.get(currency.code) ?? []),
      accountId,
    ]);
  }
  const key = [...needed]
    .map(([code, ids]) => `${code}=${ids.sort().join(',')}`)
    .sort()
    .join(';');

  useEffect(() => {
    if (!fx.base || key === '') return;
    const update = () => {
      if (document.visibilityState === 'hidden') return;
      for (const part of key.split(';')) {
        const [code, ids] = part.split('=');
        void ensureRates({
          prefs: store.getState().prefs.synced as SyncedPrefs,
          base: fx.base,
          code,
          accountIds: ids.split(','),
          save,
        });
      }
    };
    update();
    // Older payments that were just added need the rates of their days
    let soon: ReturnType<typeof setTimeout> | undefined;
    const stop = listen('sync-event', event => {
      if (
        (event.type === 'success' || event.type === 'applied') &&
        event.tables.includes('transactions')
      ) {
        clearTimeout(soon);
        soon = setTimeout(update, 1000);
      }
    });
    const timer = setInterval(update, 60 * 1000);
    document.addEventListener('visibilitychange', update);
    return () => {
      stop();
      clearTimeout(soon);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [fx.base, key, save, store]);
}
