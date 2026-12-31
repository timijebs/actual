import * as db from '#server/db';
import { handlers } from '#server/main';
import { runHandler, runMutator } from '#server/mutators';
import {
  budgetState,
  category,
  cell,
  closeTestBudget,
  expectEveryCentAccountedFor,
  liveExpenses,
  NEXT_MONTH,
  openTestBudget,
  THIS_MONTH,
} from '#server/tests/guapwise-budget';
import {
  on,
  startTwoDevices,
  stopTwoDevices,
  sync,
  syncBoth,
} from '#server/tests/guapwise-devices';
import {
  leaveHalfTransfersToTheApp,
  listen,
} from '#server/transactions/guapwise-half-transfers';
import type { TransactionEntity } from '#types/models';

const batch = handlers['transactions-batch-update'];

const payment = (
  id: string,
  fields: Partial<TransactionEntity> = {},
): TransactionEntity =>
  ({
    id,
    account: 'bank',
    date: '2017-01-05',
    amount: -1000,
    category: 'food',
    ...fields,
  }) as TransactionEntity;

const add = (...added: TransactionEntity[]) => runHandler(batch, { added });
const change = (id: string, fields: Partial<TransactionEntity>) =>
  runHandler(batch, { updated: [{ id, ...fields } as TransactionEntity] });
const remove = (id: string) => runHandler(batch, { deleted: [{ id }] });
const assign = (id: string, amount: number, month = THIS_MONTH) =>
  runHandler(handlers['budget/budget-amount'], { category: id, month, amount });

/** Everything the Budget screen adds up, as it stands without reopening. */
async function cells() {
  const ids = await liveExpenses();
  return [THIS_MONTH, NEXT_MONTH].map(month => [
    cell(month, 'to-budget'),
    cell(month, 'last-month-overspent'),
    cell(month, 'total-budgeted'),
    ...ids.map(id => category(month, id)),
  ]);
}

/**
 * After both have synced they show the same budget, it adds up, and what is
 * on screen is what a fresh start would show. Gives that budget back.
 */
async function expectSameOnBoth() {
  await syncBoth();
  const seen = await on('laptop', async () => {
    await expectEveryCentAccountedFor();
    return { state: await budgetState(), cells: await cells() };
  });
  await on('phone', async () => {
    await expectEveryCentAccountedFor();
    expect({ state: await budgetState(), cells: await cells() }).toEqual(seen);
  });
  // Opened again from its file
  await on('laptop', async () => expect(await cells()).toEqual(seen.cells));
  return seen.state;
}

beforeEach(async () => {
  await openTestBudget();
  await add(payment('lunch'), payment('saved', { payee: 'to-savings' }));
  await assign('food', 20000);
  await startTwoDevices();
});
afterEach(async () => {
  stopTwoDevices();
  await closeTestBudget();
});

describe('a laptop and a phone used at the same time', () => {
  it('end up with what was done on both', async () => {
    await on('laptop', async () => {
      await add(payment('train', { amount: -2300, category: 'trips' }));
      await assign('rent', 45000);
    });
    await on('phone', async () => {
      await add(payment('coffee', { amount: -350 }));
      await change('lunch', { amount: -1500 });
      await assign('fun', 5000);
    });
    const state = await expectSameOnBoth();
    expect(state.available).toEqual({
      food: 20000 - 1500 - 350,
      rent: 45000,
      fun: 5000,
      trips: -2300,
    });
  });

  it('keep the last change when both change the same thing', async () => {
    await on('laptop', async () => {
      await change('lunch', { amount: -1111 });
      await assign('food', 11111);
    });
    await on('phone', async () => {
      await change('lunch', { amount: -2222 });
      await assign('food', 22222);
    });
    const state = await expectSameOnBoth();
    expect(state.assigned).toEqual([
      { month: 201701, category: 'food', amount: 22222 },
    ]);
    expect(state.available.food).toBe(20000);
  });

  it('keep different changes to the same payment', async () => {
    await on('laptop', () => change('lunch', { category: 'fun' }));
    await on('phone', () => change('lunch', { notes: 'with Sam' }));
    const state = await expectSameOnBoth();
    expect(state.transactions).toContainEqual(
      expect.objectContaining({
        id: 'lunch',
        category: 'fun',
        notes: 'with Sam',
      }),
    );
  });

  it('delete a payment for good, also when the other one edits it', async () => {
    await on('phone', () => remove('lunch'));
    await on('laptop', () => change('lunch', { amount: -9900 }));
    const state = await expectSameOnBoth();
    expect(state.available.food).toBe(20000);
    expect(state.transactions).not.toContainEqual(
      expect.objectContaining({ id: 'lunch' }),
    );
  });

  it('delete a transfer on both sides, also when the other one edits it', async () => {
    await on('phone', () => remove('saved'));
    await on('laptop', () => change('saved', { amount: -7700 }));
    const state = await expectSameOnBoth();
    expect(state.transactions).not.toContainEqual(
      expect.objectContaining({ account: 'savings' }),
    );
  });

  it('move payments along when their category is deleted elsewhere', async () => {
    await on('phone', () =>
      runHandler(handlers['category-delete'], {
        id: 'food',
        transferId: 'fun',
      }),
    );
    await on('laptop', () => add(payment('dinner', { amount: -4000 })));
    const state = await expectSameOnBoth();
    expect(state.transactions).toContainEqual(
      expect.objectContaining({ id: 'dinner', category: 'fun' }),
    );
    await on('phone', async () =>
      expect(category(THIS_MONTH, 'fun').activity).toBe(-5000),
    );
  });

  it('show a category made on the other one, with its money', async () => {
    const id = await on('phone', async () => {
      const made = await runHandler(handlers['category-create'], {
        name: 'Presents',
        groupId: 'wants',
      });
      await assign(made, 3000);
      await add(payment('present', { category: made }));
      return made;
    });
    await expectSameOnBoth();
    await on('laptop', async () =>
      expect(category(THIS_MONTH, id)).toEqual({
        assigned: 3000,
        activity: -1000,
        available: 2000,
      }),
    );
  });

  it('undo only what was done on this one', async () => {
    await on('laptop', () => add(payment('train', { amount: -2300 })));
    await syncBoth();
    await on('phone', async () => {
      await add(payment('coffee', { amount: -350 }));
      await runHandler(handlers['undo']);
      await runHandler(handlers['undo']);
    });
    const state = await expectSameOnBoth();
    const ids = state.transactions.map(row => (row as { id: string }).id);
    expect(ids).toContain('train');
    expect(ids).not.toContain('coffee');
  });

  describe('leave no half transfer', () => {
    const halves = () =>
      db.all(
        `SELECT t.id FROM v_transactions t
         LEFT JOIN v_transactions other ON other.id = t.transfer_id
         WHERE t.transfer_id IS NOT NULL AND other.id IS NULL`,
      );

    it.each([
      ['laptop', 'phone'],
      ['phone', 'laptop'],
    ] as const)(
      'when the %s makes a transfer of what the %s deletes',
      async (one, other) => {
        await on(one, () => change('lunch', { payee: 'to-savings' }));
        await on(other, () => remove('lunch'));
        const state = await expectSameOnBoth();
        expect(await halves()).toEqual([]);
        // Only the transfer that was there before
        expect(
          state.transactions.filter(
            row => (row as { account: string }).account === 'savings',
          ),
        ).toHaveLength(1);
      },
    );

    it('and keep the half that the bank reported', async () => {
      await on('laptop', () =>
        add(
          payment('from-bank', {
            account: 'savings',
            amount: 1000,
            category: undefined,
            imported_id: 'bank-1',
          }),
        ),
      );
      await syncBoth();
      await on('laptop', () => change('lunch', { payee: 'to-savings' }));
      await on('phone', () => remove('lunch'));
      const state = await expectSameOnBoth();
      expect(await halves()).toEqual([]);
      expect(state.transactions).toContainEqual(
        expect.objectContaining({
          id: 'from-bank',
          amount: 1000,
          transfer_id: null,
        }),
      );
    });

    it('and give both halves the amount that was typed last', async () => {
      await on('laptop', () => change('lunch', { payee: 'to-savings' }));
      await on('phone', () => change('lunch', { amount: -2500 }));
      const state = await expectSameOnBoth();
      expect(
        state.transactions.filter(
          row => (row as { amount: number }).amount === 2500,
        ),
      ).toHaveLength(1);
    });

    it('and end a transfer that became a payment again on the other device', async () => {
      await on('laptop', () => change('saved', { amount: -7000 }));
      await on('phone', () =>
        change('saved', { payee: 'shop', category: 'fun' }),
      );
      const state = await expectSameOnBoth();
      expect(await halves()).toEqual([]);
      expect(state.transactions).toContainEqual(
        expect.objectContaining({
          id: 'saved',
          amount: -7000,
          payee: 'shop',
          transfer_id: null,
        }),
      );
    });

    it('and bring both halves back when the deletion is undone', async () => {
      await on('laptop', () => change('lunch', { payee: 'to-savings' }));
      await sync('laptop');
      await on('phone', () => remove('lunch'));
      await sync('phone');
      await on('phone', () => runHandler(handlers['undo']));
      const state = await expectSameOnBoth();
      expect(await halves()).toEqual([]);
      expect(state.transactions).toContainEqual(
        expect.objectContaining({ id: 'lunch', payee: 'to-savings' }),
      );
      const savings = await on('laptop', () =>
        db.first<{ total: number }>(
          "SELECT SUM(amount) AS total FROM v_transactions WHERE account = 'savings'",
        ),
      );
      expect(savings?.total).toBe(2000);
    });

    const savingsHalf = async () => {
      const row = await db.first<{ id: string; amount: number }>(
        "SELECT id, amount FROM v_transactions WHERE account = 'savings'",
      );
      return row!;
    };

    it('but leave a half alone that an earlier version left behind', async () => {
      const { id } = await savingsHalf();
      await on('laptop', () =>
        runMutator(() => db.deleteTransaction({ id: 'saved' })),
      );
      // Older versions did nothing about it when it came in
      leaveHalfTransfersToTheApp();
      await syncBoth();
      listen();

      await on('phone', () => change(id, { amount: 1500 }));
      await syncBoth();
      for (const device of ['laptop', 'phone'] as const) {
        expect(await on(device, savingsHalf)).toEqual({ id, amount: 1500 });
      }
    });

    it('but leave two currencies alone when no rate is known', async () => {
      await on('laptop', () =>
        runMutator(async () => {
          await db.update('preferences', {
            id: 'defaultCurrencyCode',
            value: 'EUR',
          });
          await db.update('preferences', {
            id: 'guapwise-account-currency-savings',
            value: JSON.stringify({ code: 'NGN', rate: null }),
          });
        }),
      );
      await syncBoth();
      const { id } = await savingsHalf();
      await on('phone', () =>
        runMutator(() => db.updateTransaction({ id, amount: 1800000 })),
      );
      await syncBoth();
      await on('laptop', async () => {
        expect((await savingsHalf()).amount).toBe(1800000);
        const saved = await db.first<{ amount: number }>(
          "SELECT amount FROM v_transactions WHERE id = 'saved'",
        );
        expect(saved?.amount).toBe(-1000);
      });
    });

    it('and look through the payments once, however many come in', async () => {
      await on('laptop', () =>
        add(...Array.from({ length: 30 }, (_, i) => payment(`many-${i}`))),
      );
      await sync('laptop');
      const all = vi.spyOn(db, 'all');
      await sync('phone');
      const looks = all.mock.calls.filter(([sql]) =>
        sql.includes('transferred_id'),
      );
      all.mockRestore();
      expect(looks).toHaveLength(1);
    });

    it('but change nothing in a process that only reads', async () => {
      leaveHalfTransfersToTheApp();
      await on('laptop', () => change('lunch', { payee: 'to-savings' }));
      await on('phone', () => remove('lunch'));
      await sync('laptop');
      const sent = () =>
        db.first<{ count: number }>(
          'SELECT COUNT(*) AS count FROM messages_crdt',
        );
      const onLaptop = await on('laptop', sent);
      await sync('phone');
      // The phone has the laptop's changes and its own, and made no others
      const onPhone = await on('phone', sent);
      await sync('laptop');
      expect(await on('laptop', sent)).toEqual(onPhone);
      expect(onPhone!.count).toBe(onLaptop!.count + 1);
    });
  });
});
