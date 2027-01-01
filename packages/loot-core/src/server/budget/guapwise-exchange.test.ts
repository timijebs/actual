import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { handlers } from '#server/main';
import { runHandler } from '#server/mutators';
import * as sheet from '#server/sheet';
import {
  category,
  cell,
  closeTestBudget,
  expectWorthAccountedFor,
  holdCurrency,
  openTestBudget,
} from '#server/tests/guapwise-budget';
import * as monthUtils from '#shared/months';
import { q } from '#shared/query';

import { createAllBudgets } from './base';

let today = '2017-01-01';
beforeEach(() => {
  vi.spyOn(monthUtils, 'currentDay').mockImplementation(() => today);
});

const MONTH = '2017-01';

// Euros in the budget, naira in the savings account
const RATES = {
  '2016-12-26': 1500,
  '2017-01-09': 1200,
  '2017-01-13': 1000,
  '2017-01-16': 1250,
};

async function add(...added: unknown[]) {
  await runHandler(handlers['transactions-batch-update'], {
    added,
  } as Parameters<(typeof handlers)['transactions-batch-update']>[0]);
  await sheet.waitOnSpreadsheet();
}

const naira = (id: string, amount: number, date: string, more = {}) => ({
  id,
  account: 'savings',
  amount: amount * 100,
  category: amount > 0 ? 'income' : 'food',
  date,
  ...more,
});

async function openAdasBudget() {
  today = '2017-01-03';
  await openTestBudget();
  await holdCurrency('savings', RATES);
  // 300,000 naira in, 30,000 spent: 200 and 20 euros
  await add(
    naira('in', 300000, '2017-01-02'),
    naira('out', -30000, '2017-01-03'),
  );
}

async function open(day: string) {
  today = day;
  await createAllBudgets();
  await sheet.waitOnSpreadsheet();
}

const unassigned = () => cell(MONTH, 'to-budget');
const exchange = () => cell(MONTH, 'exchange-rates');

afterEach(async () => {
  await closeTestBudget();
  today = '2017-01-01';
  vi.restoreAllMocks();
});

describe('an everyday account in another currency', () => {
  it("counts each payment at its own day's rate", async () => {
    await openAdasBudget();
    // 1,000 euros were there already
    expect(unassigned()).toBe(100000 + 20000);
    expect(category(MONTH, 'food').activity).toBe(-2000);
    await open('2017-01-16');
    expect(category(MONTH, 'food').activity).toBe(-2000);
  });

  it('counts what rates did on Mondays, as one amount', async () => {
    await openAdasBudget();
    await open('2017-01-08');
    expect(exchange()).toBe(0);
    // 270,000 naira: 180 euros at 1,500 and 225 at 1,200
    await open('2017-01-09');
    expect(exchange()).toBe(4500);
    expect(unassigned()).toBe(120000 + 4500);
    await open('2017-01-15');
    expect(exchange()).toBe(4500);
    await open('2017-01-16');
    expect(exchange()).toBe(3600);
    await expectWorthAccountedFor();
  });

  it('says so when rates jump, and counts them at once when asked', async () => {
    await openAdasBudget();
    await open('2017-01-12');
    expect(
      await handlers['guapwise/exchange-status']({ month: MONTH }),
    ).toMatchObject({ month: 4500, pending: 0, isBig: false });
    await open('2017-01-13');
    expect(
      await handlers['guapwise/exchange-status']({ month: MONTH }),
    ).toEqual({
      month: 4500,
      pending: 4500,
      isBig: true,
      nextCount: '2017-01-16',
      accounts: [
        {
          id: 'savings',
          name: 'savings',
          code: 'NGN',
          balance: 27000000,
          worth: 27000,
        },
      ],
    });
    await runHandler(handlers['guapwise/exchange-count']);
    await sheet.waitOnSpreadsheet();
    expect(exchange()).toBe(9000);
    await runHandler(handlers['undo']);
    await sheet.waitOnSpreadsheet();
    expect(exchange()).toBe(4500);
  });

  it('counts what changing money cost', async () => {
    await openAdasBudget();
    // 100 euros leave the bank; 150,000 naira would be fair
    await add({
      id: 'change',
      account: 'bank',
      amount: -10000,
      payee: 'to-savings',
      date: '2017-01-03',
    });
    expect(exchange()).toBe(0);
    const other = await db.first<{ id: string; amount: number }>(
      'SELECT id, amount FROM transactions WHERE transferred_id = ?',
      ['change'],
    );
    expect(other?.amount).toBe(15000000);
    await runHandler(handlers['transactions-batch-update'], {
      updated: [{ id: other!.id, amount: 14400000 }],
    });
    await sheet.waitOnSpreadsheet();
    // 6,000 naira less arrived: 4 euros; the euros that left stay
    expect(exchange()).toBe(-400);
    expect(unassigned()).toBe(120000 - 400);
    await expectWorthAccountedFor();
  });

  it('follows when the currency or its rates change, and undo', async () => {
    await openAdasBudget();
    await runHandler(handlers['guapwise/account-currency-set'], {
      accountId: 'savings',
      value: JSON.stringify({ code: 'NGN', rate: 1000, base: 'EUR' }),
      convert: false,
    });
    await sheet.waitOnSpreadsheet();
    expect(category(MONTH, 'food').activity).toBe(-3000);
    expect(unassigned()).toBe(100000 + 30000);
    await runHandler(handlers['undo']);
    await sheet.waitOnSpreadsheet();
    expect(category(MONTH, 'food').activity).toBe(-2000);
    await db.update('accounts', { id: 'savings', offbudget: 1 });
    await sheet.waitOnSpreadsheet();
    expect(unassigned()).toBe(100000);
  });

  it("adds up in the budget's currency where a screen asks for it", async () => {
    await openAdasBudget();
    const { data } = await aqlQuery(
      q('transactions')
        .filter({ 'account.offbudget': false, category: 'food' })
        .calculate({ $sum: { $budgetAmount: '$amount' } }),
    );
    expect(data).toBe(-2000);
  });
});
