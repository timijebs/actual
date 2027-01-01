// GuapWise: accounts in another currency inside the budget.
//
// Their payments are kept in their own currency. Wherever the budget adds
// payments up, GW_BUDGET_AMOUNT (an SQL function) turns each one into the
// budget's currency at its own day's rate. What rates did to the money since
// is the month's `exchange-rates` cell, part of Unassigned; the rules for it
// are in shared/guapwise-exchange.ts.
import { setBudgetAmount } from '#platform/server/sqlite/guapwiseBudgetAmount';
import * as db from '#server/db';
import * as sheet from '#server/sheet';
import { resolveName } from '#server/spreadsheet/util';
import {
  ACCOUNT_CURRENCY_PREF,
  accountRateOn,
  FX_RATES_PREF,
  readAccountCurrency,
  readFxTable,
  toBase,
} from '#shared/guapwise-currency';
import type { AccountCurrency, FxTable } from '#shared/guapwise-currency';
import {
  BIG_MOVE,
  countedUntil,
  exchangeByMonth,
  FX_COUNTED_PREF,
  gapsOn,
  mondayOnOrBefore,
} from '#shared/guapwise-exchange';
import type { ExchangeEntry } from '#shared/guapwise-exchange';
import * as monthUtils from '#shared/months';

/** The cell in each month's sheet that holds what exchange rates did. */
export const EXCHANGE_CELL = 'exchange-rates';

type Currencies = {
  base: string;
  /** Accounts kept in another currency than the budget. */
  foreign: Map<string, AccountCurrency>;
  tables: Map<string, FxTable>;
  countedByHand: Map<string, string>;
  /** Rates already looked up, by account and day. */
  known: Map<string, number | null>;
};

const none = (): Currencies => ({
  base: '',
  foreign: new Map(),
  tables: new Map(),
  countedByHand: new Map(),
  known: new Map(),
});

let currencies = none();

/** Whether a saved setting changes what money in other currencies is worth. */
export function isCurrencyPref(id: string): boolean {
  return (
    id === 'defaultCurrencyCode' ||
    id.startsWith(ACCOUNT_CURRENCY_PREF) ||
    id.startsWith(FX_RATES_PREF)
  );
}

function readCurrencies(): Currencies {
  // `guapwise-fx-` covers the rates and the days counted by hand
  const rows = db.runQuery<{ id: string; value: string | null }>(
    `SELECT id, value FROM preferences
     WHERE id = 'defaultCurrencyCode' OR id LIKE '${ACCOUNT_CURRENCY_PREF}%'
        OR id LIKE '${FX_RATES_PREF}%'`,
    [],
    true,
  );
  const prefs = new Map(rows.map(row => [row.id, row.value]));
  const result = none();
  result.base = prefs.get('defaultCurrencyCode') ?? '';
  if (!result.base) return result;
  for (const [id, value] of prefs) {
    if (id.startsWith(ACCOUNT_CURRENCY_PREF)) {
      const currency = readAccountCurrency(value, result.base);
      if (currency) {
        result.foreign.set(id.slice(ACCOUNT_CURRENCY_PREF.length), currency);
      }
    } else if (id.startsWith(FX_COUNTED_PREF)) {
      if (value) {
        result.countedByHand.set(id.slice(FX_COUNTED_PREF.length), value);
      }
    }
  }
  for (const { code } of result.foreign.values()) {
    result.tables.set(
      code,
      readFxTable(prefs.get(`${FX_RATES_PREF}${code}`), result.base),
    );
  }
  return result;
}

function rateFor(
  from: Currencies,
  account: string,
  day: string,
): number | null {
  const currency = from.foreign.get(account);
  if (!currency) return 1;
  const key = `${account} ${day}`;
  let rate = from.known.get(key);
  if (rate === undefined) {
    rate = accountRateOn(currency, from.tables.get(currency.code) ?? null, day);
    from.known.set(key, rate);
  }
  return rate;
}

/**
 * An amount of an account in the budget's currency on a day. Money with no
 * known rate counts as nothing: better missing than a thousand times off.
 */
export function inBudgetCurrency(
  account: string,
  amount: number,
  day: string,
): number {
  const rate = rateFor(currencies, account, day);
  return rate == null ? 0 : toBase(amount, rate);
}

/** Whether an account holds another currency than the budget. */
export function holdsOtherCurrency(account: string): boolean {
  return currencies.foreign.has(account);
}

/** The currency of every account that holds another one than the budget. */
export function accountCurrencies(): Map<string, string> {
  return new Map([...currencies.foreign].map(([id, { code }]) => [id, code]));
}

/** Reads the currencies and rates of the budget that is open. */
export function loadCurrencies() {
  currencies = readCurrencies();
  setBudgetAmount(
    currencies.foreign.size === 0
      ? null
      : (account, date, amount) =>
          inBudgetCurrency(account, amount, db.fromDateRepr(date)),
  );
}

const quoted = (ids: Iterable<string>) =>
  [...ids].map(id => `'${id.replace(/'/g, "''")}'`).join(', ');

/**
 * SQL for an amount in the budget's currency. The function is only called
 * for accounts that need it, so other budgets pay nothing for this.
 */
export function budgetAmountSql(
  amount: string,
  account: string,
  date: string,
): string {
  if (currencies.foreign.size === 0) return amount;
  return `(CASE WHEN ${account} IN (${quoted(currencies.foreign.keys())})
    THEN GW_BUDGET_AMOUNT(${account}, ${date}, ${amount}) ELSE ${amount} END)`;
}

function onBudgetForeignAccounts(): Array<{ id: string; name: string }> {
  if (currencies.foreign.size === 0) return [];
  return db.runQuery<{ id: string; name: string }>(
    `SELECT id, name FROM accounts
     WHERE offbudget = 0 AND id IN (${quoted(currencies.foreign.keys())})`,
    [],
    true,
  );
}

function readEntries(accounts: Array<{ id: string }>): ExchangeEntry[] {
  if (accounts.length === 0) return [];
  const ids = new Set(accounts.map(account => account.id));
  const rows = db.runQuery<{
    account: string;
    date: number;
    amount: number;
    otherAccount: string | null;
    otherDate: number | null;
    otherAmount: number | null;
  }>(
    `SELECT t.account, t.date, t.amount, oa.id AS otherAccount,
            o.date AS otherDate, o.amount AS otherAmount
       FROM v_transactions_internal_alive t
       LEFT JOIN transactions o ON o.id = t.transfer_id AND o.tombstone = 0
       LEFT JOIN accounts oa ON oa.id = o.acct AND oa.offbudget = 0
      WHERE t.is_parent = 0 AND t.account IN (${quoted(ids)})`,
    [],
    true,
  );
  return rows.map(row => {
    const date = db.fromDateRepr(row.date);
    const entry: ExchangeEntry = {
      account: row.account,
      date,
      amount: row.amount,
      value: inBudgetCurrency(row.account, row.amount, date),
    };
    if (row.otherAccount && row.otherDate != null) {
      const otherDate = db.fromDateRepr(row.otherDate);
      entry.other = {
        date: otherDate,
        value: inBudgetCurrency(
          row.otherAccount,
          row.otherAmount ?? 0,
          otherDate,
        ),
        counted: ids.has(row.otherAccount),
      };
    }
    return entry;
  });
}

/** Works out every month's exchange rates again, and saves what changed. */
export function updateExchangeCells() {
  const { createdMonths, budgetType } = sheet.get().meta();
  if (!createdMonths || budgetType === 'tracking') return;
  const months = [...(createdMonths as Set<string>)].sort();
  const amounts = exchangeByMonth({
    entries: readEntries(onBudgetForeignAccounts()),
    months,
    today: monthUtils.currentDay(),
    countedByHand: month => currencies.countedByHand.get(month),
    worthOn: inBudgetCurrency,
  });
  for (const month of months) {
    const sheetName = monthUtils.sheetForMonth(month);
    const amount = amounts.get(month) ?? 0;
    if (
      (sheet.get().getCellValueLoose(sheetName, EXCHANGE_CELL) ?? 0) !== amount
    ) {
      sheet.get().set(resolveName(sheetName, EXCHANGE_CELL), amount);
    }
  }
}

/**
 * After a currency or a rate changed: payments whose worth is another one
 * now are added up again, and only those.
 */
function recomputeSpent(before: Currencies) {
  const accounts = new Set([
    ...before.foreign.keys(),
    ...currencies.foreign.keys(),
  ]);
  if (accounts.size === 0) return;
  const rows = db.runQuery<{ account: string; date: number; category: string }>(
    `SELECT DISTINCT account, date, category FROM v_transactions_internal_alive
     WHERE category IS NOT NULL AND account IN (${quoted(accounts)})`,
    [],
    true,
  );
  const cells = new Set<string>();
  for (const { account, date, category } of rows) {
    const day = db.fromDateRepr(date);
    if (rateFor(before, account, day) !== rateFor(currencies, account, day)) {
      cells.add(
        resolveName(
          monthUtils.sheetForMonth(monthUtils.monthFromDate(day)),
          `sum-amount-${category}`,
        ),
      );
    }
  }
  for (const name of cells) {
    if (sheet.get().hasCell(name)) sheet.get().recompute(name);
  }
}

type Rows = Map<string, Map<string, Record<string, unknown>>>;

/** Called with every change to the budget, inside one sheet transaction. */
export function onBudgetChanges(oldValues: Rows, newValues: Rows) {
  const changedPrefs = [...(newValues.get('preferences')?.keys() ?? [])];
  const pricesChanged = changedPrefs.some(isCurrencyPref);
  if (pricesChanged) {
    const before = currencies;
    loadCurrencies();
    recomputeSpent(before);
  }
  const isForeign = (row: Record<string, unknown>, field: string) =>
    typeof row[field] === 'string' && currencies.foreign.has(row[field]);
  // The other half of a transfer matters too, wherever it is
  const touchesForeign = (['transactions', 'accounts'] as const).some(table =>
    [oldValues, newValues].some(values =>
      [...(values.get(table)?.values() ?? [])].some(
        row =>
          isForeign(row, table === 'accounts' ? 'id' : 'acct') ||
          (currencies.foreign.size > 0 && row.transferred_id != null),
      ),
    ),
  );
  if (pricesChanged || touchesForeign) updateExchangeCells();
}

export type ExchangeStatus = {
  /** In this month's Unassigned so far, per the last count. */
  month: number;
  /** What rates did since they were last counted. */
  pending: number;
  /** Large enough to say so before Monday. */
  isBig: boolean;
  /** The next day rates are counted by themselves. */
  nextCount: string;
  accounts: Array<{
    id: string;
    name: string;
    code: string;
    balance: number;
    worth: number;
  }>;
};

/** What the Unassigned card says about exchange rates; null when nothing. */
export async function getExchangeStatus({
  month,
}: {
  month: string;
}): Promise<ExchangeStatus | null> {
  const accounts = onBudgetForeignAccounts();
  if (accounts.length === 0) return null;
  updateExchangeCells();
  await sheet.waitOnSpreadsheet();
  const today = monthUtils.currentDay();
  const entries = readEntries(accounts);
  const thisMonth = monthUtils.monthFromDate(today);
  const counted = countedUntil(
    thisMonth,
    today,
    currencies.countedByHand.get(thisMonth),
  );
  const now = gapsOn(entries, today, inBudgetCurrency);
  const then = gapsOn(entries, counted, inBudgetCurrency);
  let pending = 0;
  let worth = 0;
  for (const [id, { gap, worth: amount }] of now) {
    pending += gap - (then.get(id)?.gap ?? 0);
    worth += Math.abs(amount);
  }
  const shown = accounts.flatMap(({ id, name }) => {
    const money = now.get(id);
    const code = currencies.foreign.get(id)?.code;
    return money && code && money.balance !== 0
      ? [{ id, name, code, balance: money.balance, worth: money.worth }]
      : [];
  });
  return {
    month: Number(
      sheet.getCellValue(monthUtils.sheetForMonth(month), EXCHANGE_CELL) ?? 0,
    ),
    pending,
    isBig: Math.abs(pending) >= Math.max(1, worth - pending) * BIG_MOVE,
    nextCount: monthUtils.addDays(mondayOnOrBefore(today), 7),
    accounts: shown,
  };
}

/** Counts what rates did up to today, without waiting for Monday. */
export async function countExchangeNow() {
  const today = monthUtils.currentDay();
  await db.update('preferences', {
    id: `${FX_COUNTED_PREF}${monthUtils.monthFromDate(today)}`,
    value: today,
  });
}
