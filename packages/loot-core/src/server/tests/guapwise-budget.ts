// A small made-up budget for tests, and the one check that matters most:
// every cent in the bank is somewhere in the budget, once.
import * as budget from '#server/budget/base';
import {
  countExchangeNow,
  inBudgetCurrency,
} from '#server/budget/guapwise-exchange';
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { runMutator } from '#server/mutators';
import { app as schedulesApp } from '#server/schedules/app';
import * as sheet from '#server/sheet';
import { loadRules } from '#server/transactions/transaction-rules';
import { clearUndo } from '#server/undo';
import * as monthUtils from '#shared/months';

/** In tests today is 2017-01-01. */
export const THIS_MONTH = '2017-01';
export const NEXT_MONTH = '2017-02';
export const LAST_MONTH = '2016-12';

export const EXPENSES = ['food', 'rent', 'fun', 'trips'] as const;

/**
 * Two accounts in the budget (bank, savings), one outside it (loan), an
 * income category and four expense ones. `to-<account>` are the transfer
 * payees. Months run from the first payment, so there is one in October.
 */
export async function openTestBudget() {
  await global.emptyDatabase()();
  clearUndo();
  await loadMappings();
  await loadRules();
  await sheet.loadSpreadsheet(db);
  await runMutator(async () => {
    for (const [id, offbudget] of [
      ['bank', 0],
      ['savings', 0],
      ['loan', 1],
    ] as const) {
      await db.insertAccount({ id, name: id, offbudget });
      await db.insertPayee({ id: `to-${id}`, name: '', transfer_acct: id });
    }
    await db.insertPayee({ id: 'shop', name: 'Shop' });
    await db.insertCategoryGroup({
      id: 'income-group',
      name: 'Income',
      is_income: 1,
    });
    await db.insertCategory({
      id: 'income',
      name: 'Pay',
      cat_group: 'income-group',
      is_income: 1,
    });
    await db.insertCategoryGroup({ id: 'needs', name: 'Needs' });
    await db.insertCategoryGroup({ id: 'wants', name: 'Wants' });
    for (const id of EXPENSES) {
      await db.insertCategory({
        id,
        name: id,
        cat_group: id === 'food' || id === 'rent' ? 'needs' : 'wants',
      });
    }
    await db.insertTransaction({
      id: 'first-pay',
      account: 'bank',
      amount: 100000,
      category: 'income',
      date: '2016-10-03',
    });
  });
  await budget.createAllBudgets();
  await sheet.waitOnSpreadsheet();
  schedulesApp.startServices();
}

export async function closeTestBudget() {
  await schedulesApp.stopServices();
  clearUndo();
}

export function cell(month: string, name: string): number {
  return Number(sheet.getCellValue(monthUtils.sheetForMonth(month), name) ?? 0);
}

/** What a category shows in a month, in cents. */
export function category(month: string, id: string) {
  return {
    assigned: cell(month, `budget-${id}`),
    activity: cell(month, `sum-amount-${id}`),
    available: cell(month, `leftover-${id}`),
  };
}

/** The expense categories there are now, deleted ones left out. */
export async function liveExpenses() {
  const rows = await db.all<{ id: string }>(
    `SELECT id FROM categories WHERE is_income = 0 AND tombstone = 0
     ORDER BY sort_order, id`,
  );
  return rows.map(row => row.id);
}

/**
 * Keeps an account in another currency, from day one: what a unit of the
 * budget's currency (euros here) costs on each day there is a rate for.
 */
export async function holdCurrency(
  account: string,
  rates: Record<string, number>,
  code = 'NGN',
) {
  await runMutator(async () => {
    for (const [id, value] of [
      ['defaultCurrencyCode', 'EUR'],
      [
        `guapwise-fx-${code}`,
        JSON.stringify({ base: 'EUR', fetched: '2017-01-01', rates }),
      ],
      [
        `guapwise-account-currency-${account}`,
        JSON.stringify({ code, rate: null }),
      ],
    ]) {
      await db.update('preferences', { id, value });
    }
  });
  await sheet.waitOnSpreadsheet();
}

/**
 * With accounts in other currencies: counts rates up to today, then checks
 * that the categories and Unassigned hold what all the accounts are really
 * worth, payments dated later at their own day's rate.
 */
export async function expectWorthAccountedFor() {
  const { end } = await budget.createAllBudgets();
  const today = monthUtils.currentDay();
  await runMutator(() => countExchangeNow());
  await sheet.waitOnSpreadsheet();
  const rows = await db.all<{
    account: string;
    amount: number;
    date: number;
    unsorted: number;
  }>(
    `SELECT t.account, t.amount, t.date,
            t.category IS NULL AND oa.id IS NULL AS unsorted
     FROM v_transactions_internal_alive t
     JOIN accounts a ON a.id = t.account
     LEFT JOIN transactions o ON o.id = t.transfer_id AND o.tombstone = 0
     LEFT JOIN accounts oa ON oa.id = o.acct AND oa.offbudget = 0
     WHERE a.offbudget = 0 AND t.is_parent = 0`,
  );
  const balances = new Map<string, number>();
  let worth = 0;
  let unsorted = 0;
  for (const { account, amount, date, unsorted: isUnsorted } of rows) {
    const day = db.fromDateRepr(date);
    const value = inBudgetCurrency(account, amount, day);
    if (isUnsorted) unsorted += value;
    if (day > today) worth += value;
    else balances.set(account, (balances.get(account) ?? 0) + amount);
  }
  for (const [account, balance] of balances) {
    worth += inBudgetCurrency(account, balance, today);
  }
  const held = (await liveExpenses()).reduce(
    (total, id) => total + cell(end, `leftover-${id}`),
    0,
  );
  expect(cell(end, 'to-budget') + held + unsorted).toBe(worth);
}

async function sum(where: string) {
  const row = await db.first<{ total: number | null }>(
    `SELECT SUM(t.amount) AS total FROM v_transactions_internal_alive t
     JOIN accounts a ON a.id = t.account
     WHERE a.offbudget = 0 AND t.is_parent = 0 ${where}`,
  );
  return row?.total ?? 0;
}

/**
 * The money in the budget's accounts, and where the budget says it is: in
 * the categories, still unassigned, or in payments with no category yet.
 * The two totals must always be the same.
 */
export async function moneyInAndOut() {
  const { end } = await budget.createAllBudgets();
  await sheet.waitOnSpreadsheet();
  const held = (await liveExpenses()).reduce(
    (total, id) => total + cell(end, `leftover-${id}`),
    0,
  );
  const unsorted = await sum('AND t.category IS NULL');
  return {
    inAccounts: await sum(''),
    inBudget: cell(end, 'to-budget') + held + unsorted,
  };
}

export async function expectEveryCentAccountedFor() {
  const { inAccounts, inBudget } = await moneyInAndOut();
  expect(inBudget).toBe(inAccounts);
}

/** What a person would see: live rows, amounts assigned and settings. */
export async function budgetState() {
  await sheet.waitOnSpreadsheet();
  const read = (sql: string) => db.all(sql);
  return {
    transactions: await read(
      `SELECT id, account, amount, payee, category, date, notes, is_parent,
              is_child, parent_id, transfer_id
       FROM v_transactions ORDER BY id`,
    ),
    categories: await read(
      'SELECT id, name, cat_group FROM categories WHERE tombstone = 0 ORDER BY id',
    ),
    payees: await read(
      `SELECT p.id, p.name, m.targetId FROM payees p
       JOIN payee_mapping m ON m.id = p.id
       WHERE p.tombstone = 0 ORDER BY p.id`,
    ),
    assigned: await read(
      `SELECT month, category, amount FROM zero_budgets
       WHERE amount != 0 AND category IN
         (SELECT id FROM categories WHERE tombstone = 0)
       ORDER BY month, category`,
    ),
    preferences: await read(
      `SELECT id, value FROM preferences
       WHERE value IS NOT NULL AND value != '' ORDER BY id`,
    ),
    notes: await read(
      "SELECT id, note FROM notes WHERE note IS NOT NULL AND note != '' ORDER BY id",
    ),
    available: Object.fromEntries(
      (await liveExpenses()).map(id => [
        id,
        category(THIS_MONTH, id).available,
      ]),
    ),
  };
}
