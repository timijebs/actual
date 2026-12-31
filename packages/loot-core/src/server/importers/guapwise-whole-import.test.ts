import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as fs from '#platform/server/fs';
import { unassignedNow } from '#server/ai/guapwise-ai-look';
import * as db from '#server/db';
import { handlers } from '#server/main';
import { runHandler } from '#server/mutators';
import * as sheet from '#server/sheet';
import {
  expectEveryCentAccountedFor,
  category as shown,
} from '#server/tests/guapwise-budget';

import { IMPORT_CHECK_PREF } from './ynab5-check';
import type { ImportCheck } from './ynab5-check';

// A small made-up budget, exported by the other app: amounts in thousandths.
// Its own totals below were worked out by hand, not by our code.

const account = (
  id: string,
  type: string,
  on_budget: boolean,
  balance: number,
) => ({
  id,
  name: id,
  type,
  on_budget,
  closed: false,
  note: null,
  balance,
  cleared_balance: balance,
  uncleared_balance: 0,
  transfer_payee_id: `to-${id}`,
  deleted: false,
});

const group = (id: string, name: string) => ({
  id,
  name,
  hidden: false,
  deleted: false,
});

const category = (
  id: string,
  category_group_id: string,
  fields: Record<string, unknown> = {},
) => ({
  id,
  name: id,
  category_group_id,
  hidden: false,
  deleted: false,
  budgeted: 0,
  activity: 0,
  balance: 0,
  ...fields,
});

const inflow = category('inflow', 'internal', {
  name: 'Inflow: Ready to Assign',
});
const food = category('Food', 'needs', {
  goal_type: 'NEED',
  goal_cadence: 1,
  goal_cadence_frequency: 1,
  goal_target: 200000,
  goal_creation_month: '2016-11-01',
  goal_needs_whole_amount: false,
});
const rent = category('Rent', 'needs');
const trips = category('Trips', 'wants');

const payment = (
  id: string,
  account_id: string,
  date: string,
  amount: number,
  fields: Record<string, unknown> = {},
) => ({
  id,
  account_id,
  date,
  amount,
  memo: null,
  cleared: 'cleared',
  approved: true,
  payee_id: 'shop',
  category_id: null,
  transfer_account_id: null,
  transfer_transaction_id: null,
  import_id: null,
  deleted: false,
  ...fields,
});

const month = (
  date: string,
  to_be_budgeted: number,
  numbers: Record<string, [number, number, number]>,
) => ({
  month: date,
  note: null,
  income: 0,
  budgeted: 0,
  activity: 0,
  to_be_budgeted,
  deleted: false,
  categories: [food, rent, trips].map(entry => {
    const [budgeted, activity, balance] = numbers[entry.id];
    return { ...entry, budgeted, activity, balance };
  }),
});

const EXPORT = {
  data: {
    budget: {
      id: 'made-up',
      name: 'Made-up budget',
      date_format: { format: 'DD/MM/YYYY' },
      currency_format: {
        iso_code: 'EUR',
        example_format: '123 456,78',
        decimal_digits: 2,
        decimal_separator: ',',
        symbol_first: false,
        group_separator: ' ',
        currency_symbol: '€',
        display_symbol: true,
      },
      accounts: [
        account('Bank', 'checking', true, 1203440),
        account('Savings', 'savings', true, 300000),
        account('Loan', 'otherLiability', false, -4900000),
      ],
      payees: [
        { id: 'shop', name: 'Corner shop', deleted: false },
        { id: 'work', name: 'Work', deleted: false },
        ...['Bank', 'Savings', 'Loan'].map(id => ({
          id: `to-${id}`,
          name: `Transfer : ${id}`,
          transfer_account_id: id,
          deleted: false,
        })),
      ],
      payee_locations: [],
      category_groups: [
        group('internal', 'Internal Master Category'),
        group('needs', 'Needs'),
        group('wants', 'Wants'),
      ],
      categories: [inflow, food, rent, trips],
      transactions: [
        payment('pay-1', 'Bank', '2016-11-01', 2500000, {
          payee_id: 'work',
          category_id: 'inflow',
        }),
        payment('food-1', 'Bank', '2016-11-10', -250000, {
          category_id: 'Food',
          memo: 'big shop',
        }),
        // Savings: both halves are in the export
        payment('save-1', 'Bank', '2016-11-12', -300000, {
          payee_id: 'to-Savings',
          transfer_account_id: 'Savings',
          transfer_transaction_id: 'save-2',
        }),
        payment('save-2', 'Savings', '2016-11-12', 300000, {
          payee_id: 'to-Bank',
          transfer_account_id: 'Bank',
          transfer_transaction_id: 'save-1',
        }),
        // One payment for two categories
        payment('split', 'Bank', '2016-12-05', -96560, {}),
        payment('rent-1', 'Bank', '2016-12-06', -550000, {
          category_id: 'Rent',
        }),
        // Paying off a loan outside the budget is spending
        payment('loan-1', 'Bank', '2016-12-20', -100000, {
          payee_id: 'to-Loan',
          category_id: 'Trips',
          transfer_account_id: 'Loan',
          transfer_transaction_id: 'loan-2',
        }),
        payment('loan-2', 'Loan', '2016-12-20', 100000, {
          payee_id: 'to-Bank',
          transfer_account_id: 'Bank',
          transfer_transaction_id: 'loan-1',
        }),
        payment('loan-0', 'Loan', '2016-11-01', -5000000),
        payment('gone', 'Bank', '2016-12-21', -99990, {
          category_id: 'Food',
          deleted: true,
        }),
      ],
      subtransactions: [
        ['split-1', -56560, 'Food'],
        ['split-2', -40000, 'Trips'],
      ].map(([id, amount, category_id]) => ({
        id,
        transaction_id: 'split',
        amount,
        memo: null,
        payee_id: null,
        category_id,
        transfer_account_id: null,
        deleted: false,
      })),
      scheduled_transactions: [
        {
          id: 'rent-bill',
          date_first: '2016-12-06',
          date_next: '2017-01-06',
          frequency: 'monthly',
          amount: -550000,
          memo: null,
          account_id: 'Bank',
          payee_id: 'shop',
          category_id: 'Rent',
          transfer_account_id: null,
          deleted: false,
        },
      ],
      scheduled_subtransactions: [],
      // November overspends Food by 50.00: it comes out of December
      months: [
        month('2016-11-01', 1700000, {
          Food: [200000, -250000, -50000],
          Rent: [550000, 0, 550000],
          Trips: [50000, 0, 50000],
        }),
        month('2016-12-01', 1360000, {
          Food: [200000, -56560, 143440],
          Rent: [0, -550000, 0],
          Trips: [90000, -140000, 0],
        }),
        month('2017-01-01', 860000, {
          Food: [0, 0, 143440],
          Rent: [500000, 0, 500000],
          Trips: [0, 0, 0],
        }),
      ],
    },
  },
};

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'guapwise-import-'));
  fs._setDocumentDir(folder);
});

afterEach(async () => {
  await runHandler(handlers['close-budget']);
  fs._setDocumentDir(null as unknown as string);
  rmSync(folder, { recursive: true });
});

async function importMadeUpBudget() {
  const file = new TextEncoder().encode(JSON.stringify(EXPORT));
  const result = await runHandler(handlers['import-budget'], {
    type: 'ynab5',
    filename: 'export.json',
    buffer: file.buffer as ArrayBuffer,
  });
  expect(result.error).toBeUndefined();
  await sheet.waitOnSpreadsheet();
}

async function idOf(name: string) {
  const row = await db.first<{ id: string }>(
    'SELECT id FROM categories WHERE name = ? AND tombstone = 0',
    [name],
  );
  return row!.id;
}

describe('importing a whole budget', () => {
  it('gives the same numbers as the app it came from', async () => {
    await importMadeUpBudget();
    const row = await db.first<{ value: string }>(
      'SELECT value FROM preferences WHERE id = ?',
      [IMPORT_CHECK_PREF],
    );
    const check: ImportCheck = JSON.parse(row!.value);
    expect(check.accounts).toEqual({ total: 3, matching: 3, differing: [] });
    expect(check.categoryMonths).toEqual({
      total: 9,
      matching: 9,
      differing: [],
    });
    expect(check.unassigned).toMatchObject({
      total: 3,
      matching: 3,
      differing: [],
    });

    // And once more without the card's own maths
    expect(shown('2016-11', await idOf('Food')).available).toBe(-5000);
    expect(shown('2016-12', await idOf('Food')).available).toBe(14344);
    expect(shown('2017-01', await idOf('Rent')).available).toBe(50000);
    expect(await unassignedNow()).toBe(86000);
    await expectEveryCentAccountedFor();
  });

  it('keeps transfers, splits, targets, bills and the currency', async () => {
    await importMadeUpBudget();
    const savings = await db.all<{ amount: number; other: string }>(
      `SELECT t.amount, other_account.name AS other FROM v_transactions t
       JOIN accounts a ON a.id = t.account AND a.name = 'Savings'
       JOIN v_transactions other ON other.id = t.transfer_id
       JOIN accounts other_account ON other_account.id = other.account`,
    );
    expect(savings).toEqual([{ amount: 30000, other: 'Bank' }]);

    const parts = await db.all<{ amount: number; name: string }>(
      `SELECT t.amount, c.name FROM v_transactions t
       JOIN categories c ON c.id = t.category
       WHERE t.is_child = 1 ORDER BY t.amount`,
    );
    expect(parts).toEqual([
      { amount: -5656, name: 'Food' },
      { amount: -4000, name: 'Trips' },
    ]);
    expect(
      await db.all('SELECT id FROM v_transactions WHERE amount = -9999'),
    ).toEqual([]);

    const prefs = new Map(
      (
        await db.all<{ id: string; value: string }>(
          'SELECT id, value FROM preferences',
        )
      ).map(pref => [pref.id, pref.value]),
    );
    expect(prefs.get('defaultCurrencyCode')).toBe('EUR');
    expect(prefs.get('dateFormat')).toBe('dd/MM/yyyy');
    expect(prefs.get('numberFormat')).toBe('space-comma');
    expect(
      JSON.parse(prefs.get(`guapwise-target-${await idOf('Food')}`) ?? 'null'),
    ).toMatchObject({
      cadence: 'monthly',
      amount: 20000,
      mode: 'refill',
      from: '2016-11',
    });

    const bills = await db.all<{ next_date: number }>(
      'SELECT next_date FROM v_schedules WHERE tombstone = 0',
    );
    expect(bills).toEqual([{ next_date: 20170106 }]);
  });
});
