import { unassignedNow } from '#server/ai/guapwise-ai-look';
import * as db from '#server/db';
import { runMutator } from '#server/mutators';
import { createPayInNPlan } from '#server/schedules/guapwise-pay-in-n';
import * as sheet from '#server/sheet';
import {
  category,
  cell,
  closeTestBudget,
  expectEveryCentAccountedFor,
  LAST_MONTH,
  NEXT_MONTH,
  openTestBudget,
  THIS_MONTH,
} from '#server/tests/guapwise-budget';
import { batchUpdateTransactions } from '#server/transactions';
import { loadRules } from '#server/transactions/transaction-rules';
import type { TransactionEntity } from '#types/models';

import { coverOverspending, setBudget, transferCategory } from './actions';

beforeEach(openTestBudget);
afterEach(closeTestBudget);

type NewTransaction = Partial<TransactionEntity> & {
  amount: number;
  date: string;
};

let added = 0;
async function add(...transactions: NewTransaction[]) {
  const ids = transactions.map(({ id }) => id ?? `added-${++added}`);
  await runMutator(() =>
    batchUpdateTransactions({
      added: transactions.map((transaction, index) => ({
        account: 'bank',
        ...transaction,
        id: ids[index],
      })) as TransactionEntity[],
    }),
  );
  await sheet.waitOnSpreadsheet();
  return ids;
}

async function assign(id: string, month: string, amount: number) {
  await runMutator(() => setBudget({ category: id, month, amount }));
  await sheet.waitOnSpreadsheet();
}

describe('Unassigned', () => {
  it('is the money in the accounts until it is given a job', async () => {
    expect(await unassignedNow()).toBe(100000);
    await assign('food', THIS_MONTH, 30000);
    expect(await unassignedNow()).toBe(70000);
    // Money assigned in a later month is gone from Unassigned today too
    await assign('rent', NEXT_MONTH, 50000);
    expect(await unassignedNow()).toBe(20000);
    // Spending from a category does not touch it
    await add({ amount: -12000, category: 'food', date: '2017-01-05' });
    expect(await unassignedNow()).toBe(20000);
    expect(category(THIS_MONTH, 'food')).toEqual({
      assigned: 30000,
      activity: -12000,
      available: 18000,
    });
    await expectEveryCentAccountedFor();
  });

  it('goes below zero when more is assigned than there is', async () => {
    await assign('rent', THIS_MONTH, 130000);
    expect(await unassignedNow()).toBe(-30000);
    await expectEveryCentAccountedFor();
  });

  it('does not count money outside the budget', async () => {
    await add({ account: 'loan', amount: -500000, date: '2017-01-02' });
    expect(await unassignedNow()).toBe(100000);
    await expectEveryCentAccountedFor();
  });
});

describe('overspending', () => {
  it('comes out of Unassigned only once its month is over', async () => {
    await assign('food', THIS_MONTH, 10000);
    await add({ amount: -15000, category: 'food', date: '2017-01-10' });
    expect(category(THIS_MONTH, 'food').available).toBe(-5000);
    // Not yet: this month is still running
    expect(await unassignedNow()).toBe(90000);
    // Next month starts from zero, and pays for it
    expect(category(NEXT_MONTH, 'food').available).toBe(0);
    expect(cell(NEXT_MONTH, 'last-month-overspent')).toBe(-5000);
    expect(cell(NEXT_MONTH, 'to-budget')).toBe(85000);
    await expectEveryCentAccountedFor();
  });

  it('of a past month is already out of Unassigned', async () => {
    await assign('food', LAST_MONTH, 10000);
    await add({ amount: -15000, category: 'food', date: '2016-12-10' });
    expect(category(THIS_MONTH, 'food').available).toBe(0);
    expect(await unassignedNow()).toBe(85000);
    await expectEveryCentAccountedFor();
  });

  it('is gone everywhere once it is covered', async () => {
    await assign('food', THIS_MONTH, 10000);
    await assign('fun', THIS_MONTH, 20000);
    await add({ amount: -15000, category: 'food', date: '2017-01-10' });
    await runMutator(() =>
      coverOverspending({
        month: THIS_MONTH,
        from: 'fun',
        to: 'food',
        currencyCode: 'EUR',
      }),
    );
    await sheet.waitOnSpreadsheet();
    expect(category(THIS_MONTH, 'food').available).toBe(0);
    expect(category(THIS_MONTH, 'fun').available).toBe(15000);
    expect(cell(NEXT_MONTH, 'last-month-overspent')).toBe(0);
    expect(await unassignedNow()).toBe(70000);
    await expectEveryCentAccountedFor();
  });
});

describe('moving money', () => {
  it('takes from one category what the other gets', async () => {
    await assign('food', THIS_MONTH, 30000);
    await runMutator(() =>
      transferCategory({
        month: THIS_MONTH,
        amount: 12345,
        from: 'food',
        to: 'fun',
        currencyCode: 'EUR',
      }),
    );
    await sheet.waitOnSpreadsheet();
    expect(category(THIS_MONTH, 'food').available).toBe(17655);
    expect(category(THIS_MONTH, 'fun').available).toBe(12345);
    expect(await unassignedNow()).toBe(70000);

    // And back to Unassigned
    await runMutator(() =>
      transferCategory({
        month: THIS_MONTH,
        amount: 12345,
        from: 'fun',
        to: 'to-budget',
        currencyCode: 'EUR',
      }),
    );
    await sheet.waitOnSpreadsheet();
    expect(category(THIS_MONTH, 'fun').available).toBe(0);
    expect(await unassignedNow()).toBe(82345);
    await expectEveryCentAccountedFor();
  });
});

describe('transfers in the budget', () => {
  it('between two accounts of the budget change nothing in it', async () => {
    await assign('food', THIS_MONTH, 30000);
    const [id] = await add({
      amount: -25000,
      payee: 'to-savings',
      category: 'food',
      date: '2017-01-04',
    });
    // The category typed by mistake is taken off: the money was not spent
    expect((await db.getTransaction(id))?.category).toBeNull();
    expect(category(THIS_MONTH, 'food').available).toBe(30000);
    expect(await unassignedNow()).toBe(70000);
    await expectEveryCentAccountedFor();
  });

  it('to an account outside the budget are spending', async () => {
    await assign('trips', THIS_MONTH, 30000);
    await add({
      amount: -25000,
      payee: 'to-loan',
      category: 'trips',
      date: '2017-01-04',
    });
    expect(category(THIS_MONTH, 'trips').available).toBe(5000);
    expect(await unassignedNow()).toBe(70000);
    await expectEveryCentAccountedFor();
  });

  it('count once when a payment becomes one, and again when it is no longer', async () => {
    await assign('food', THIS_MONTH, 30000);
    const [id] = await add({
      amount: -10000,
      payee: 'shop',
      category: 'food',
      date: '2017-01-04',
    });
    expect(category(THIS_MONTH, 'food').available).toBe(20000);
    const update = async (fields: Partial<TransactionEntity>) => {
      await runMutator(() =>
        batchUpdateTransactions({
          updated: [{ id, ...fields } as TransactionEntity],
        }),
      );
      await expectEveryCentAccountedFor();
    };
    await update({ payee: 'to-savings' });
    expect(category(THIS_MONTH, 'food').available).toBe(30000);
    await update({ amount: -8000 });
    await update({ payee: 'shop', category: 'food' });
    expect(category(THIS_MONTH, 'food').available).toBe(22000);
    const left = await db.all(
      "SELECT id FROM v_transactions WHERE account = 'savings'",
    );
    expect(left).toEqual([]);
  });
});

describe('Pay in N in the budget', () => {
  it('spends only the instalments, never the whole purchase', async () => {
    await assign('fun', THIS_MONTH, 4000);
    const [paid] = await add({
      amount: -4000,
      payee: 'shop',
      date: '2017-01-01',
    });
    await runMutator(() =>
      createPayInNPlan({
        transactionId: paid,
        shop: 'Sofa shop',
        provider: 'Klarna',
        total: 12000,
        count: 3,
        every: 'month',
        category: 'fun',
      }),
    );
    await loadRules();
    await expectEveryCentAccountedFor();
    expect(category(THIS_MONTH, 'fun')).toEqual({
      assigned: 4000,
      activity: -4000,
      available: 0,
    });
    expect(category(NEXT_MONTH, 'fun').activity).toBe(0);
    expect(await unassignedNow()).toBe(96000);
  });
});

describe('split payments', () => {
  it('spend each part from its own category', async () => {
    await add(
      {
        id: 'split',
        amount: -10000,
        payee: 'shop',
        date: '2017-01-03',
        is_parent: true,
      },
      {
        id: 'split-1',
        amount: -6500,
        category: 'food',
        date: '2017-01-03',
        is_child: true,
        parent_id: 'split',
      },
      {
        id: 'split-2',
        amount: -3500,
        payee: 'to-savings',
        date: '2017-01-03',
        is_child: true,
        parent_id: 'split',
      },
    );
    expect(category(THIS_MONTH, 'food').activity).toBe(-6500);
    // The part moved to savings is still ours
    const savings = await db.all<{ amount: number }>(
      "SELECT amount FROM v_transactions WHERE account = 'savings'",
    );
    expect(savings).toEqual([{ amount: 3500 }]);
    await expectEveryCentAccountedFor();

    await runMutator(() =>
      batchUpdateTransactions({ deleted: [{ id: 'split' }] }),
    );
    await expectEveryCentAccountedFor();
    expect(category(THIS_MONTH, 'food').activity).toBe(0);
    expect(
      await db.all("SELECT id FROM v_transactions WHERE account = 'savings'"),
    ).toEqual([]);
  });
});
