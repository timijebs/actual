// A small made-up budget for tests, and the one check that matters most:
// every cent in the bank is somewhere in the budget, once.
import * as budget from '#server/budget/base';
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
  return Number(
    sheet.getCellValue(monthUtils.sheetForMonth(month), name) ?? 0,
  );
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
