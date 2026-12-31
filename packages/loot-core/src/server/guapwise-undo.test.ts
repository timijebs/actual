import * as db from '#server/db';
import { handlers } from '#server/main';
import { runHandler } from '#server/mutators';
import {
  budgetState,
  closeTestBudget,
  expectEveryCentAccountedFor,
  openTestBudget,
  THIS_MONTH,
} from '#server/tests/guapwise-budget';
import { redo, undo } from '#server/undo';
import type { TransactionEntity } from '#types/models';

beforeEach(openTestBudget);
afterEach(closeTestBudget);

const batch = handlers['transactions-batch-update'];

const payment = (
  id: string,
  fields: Partial<TransactionEntity>,
): TransactionEntity =>
  ({
    id,
    account: 'bank',
    date: '2017-01-05',
    amount: -1000,
    ...fields,
  }) as TransactionEntity;

const add = (...added: TransactionEntity[]) => runHandler(batch, { added });

/** One thing a person does, given a budget that already has a few entries. */
const steps: Array<[string, () => Promise<unknown>]> = [
  ['adding a payment', () => add(payment('new', { category: 'food' }))],
  [
    'changing an amount and a category',
    () =>
      runHandler(batch, {
        updated: [
          { id: 'lunch', amount: -4321, category: 'fun' },
        ] as TransactionEntity[],
      }),
  ],
  [
    'deleting a payment',
    () => runHandler(batch, { deleted: [{ id: 'lunch' }] }),
  ],
  ['adding a transfer', () => add(payment('move', { payee: 'to-savings' }))],
  [
    'turning a payment into a transfer',
    () =>
      runHandler(batch, {
        updated: [
          { id: 'lunch', payee: 'to-savings' },
        ] as TransactionEntity[],
      }),
  ],
  [
    'turning a transfer back into a payment',
    () =>
      runHandler(batch, {
        updated: [
          { id: 'saved', payee: 'shop', category: 'fun' },
        ] as TransactionEntity[],
      }),
  ],
  [
    'deleting a transfer',
    () => runHandler(batch, { deleted: [{ id: 'saved' }] }),
  ],
  [
    'adding a split payment',
    () =>
      add(
        payment('split', { is_parent: true }),
        payment('part-1', {
          amount: -600,
          category: 'food',
          is_child: true,
          parent_id: 'split',
        }),
        payment('part-2', {
          amount: -400,
          category: 'fun',
          is_child: true,
          parent_id: 'split',
        }),
      ),
  ],
  [
    'assigning money',
    () =>
      runHandler(handlers['budget/budget-amount'], {
        category: 'rent',
        month: THIS_MONTH,
        amount: 45000,
      }),
  ],
  [
    'moving money between categories',
    () =>
      runHandler(handlers['budget/transfer-category'], {
        month: THIS_MONTH,
        amount: 2500,
        from: 'food',
        to: 'fun',
        currencyCode: 'EUR',
      }),
  ],
  [
    'setting a target',
    () =>
      runHandler(handlers['guapwise/target-save'], {
        categoryId: 'food',
        value: '{"cadence":"monthly","amount":30000,"mode":"refill"}',
        month: THIS_MONTH,
      }),
  ],
  [
    'renaming a category',
    () =>
      runHandler(handlers['category-update'], {
        id: 'food',
        name: 'Groceries',
        group: 'needs',
      }),
  ],
  [
    'deleting a category and moving its payments',
    () =>
      runHandler(handlers['category-delete'], {
        id: 'food',
        transferId: 'fun',
      }),
  ],
  [
    'merging payees',
    () =>
      runHandler(handlers['payees-merge'], {
        targetId: 'shop',
        mergeIds: ['cafe'],
      }),
  ],
  [
    'changing a setting that can be undone',
    () =>
      runHandler(handlers['preferences/save'], {
        id: 'guapwise-target-fun',
        value: '{"cadence":"monthly","amount":100,"mode":"refill"}',
      }),
  ],
];

async function fillBudget() {
  await db.insertPayee({ id: 'cafe', name: 'Cafe' });
  await add(
    payment('lunch', { payee: 'cafe', category: 'food' }),
    payment('saved', { payee: 'to-savings', amount: -7000 }),
  );
  await runHandler(handlers['budget/budget-amount'], {
    category: 'food',
    month: THIS_MONTH,
    amount: 20000,
  });
}

describe('Undo and Redo', () => {
  it.each(steps)('of %s bring back exactly what was there', async (_, step) => {
    await fillBudget();
    const before = await budgetState();
    await step();
    const after = await budgetState();
    expect(after).not.toEqual(before);

    await runHandler(undo);
    expect(await budgetState()).toEqual(before);
    await expectEveryCentAccountedFor();
    await runHandler(redo);
    expect(await budgetState()).toEqual(after);
    await expectEveryCentAccountedFor();
    await runHandler(undo);
    expect(await budgetState()).toEqual(before);
  });

  it('go back through a whole session and forward again', async () => {
    await fillBudget();
    const seen = [await budgetState()];
    const session = steps.filter(
      ([name]) => !/^(deleting a (payment|transfer)|turning)/.test(name),
    );
    for (const [, step] of session) {
      await step();
      seen.push(await budgetState());
    }
    for (let at = session.length - 1; at >= 0; at--) {
      await runHandler(undo);
      expect(await budgetState()).toEqual(seen[at]);
    }
    for (let at = 1; at <= session.length; at++) {
      await runHandler(redo);
      expect(await budgetState()).toEqual(seen[at]);
    }
    await expectEveryCentAccountedFor();
  });

  it('do nothing with nothing to undo, and forget Redo after a new change', async () => {
    const before = await budgetState();
    await runHandler(undo);
    await runHandler(redo);
    expect(await budgetState()).toEqual(before);

    await add(payment('one', { category: 'food' }));
    await runHandler(undo);
    await add(payment('two', { category: 'fun' }));
    const after = await budgetState();
    await runHandler(redo);
    expect(await budgetState()).toEqual(after);
  });
});
