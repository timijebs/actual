import { handlers } from '#server/main';
import { runHandler } from '#server/mutators';
import {
  budgetState,
  closeTestBudget,
  expectEveryCentAccountedFor,
  expectWorthAccountedFor,
  EXPENSES,
  holdCurrency,
  liveExpenses,
  openTestBudget,
} from '#server/tests/guapwise-budget';
import {
  on,
  startTwoDevices,
  stopTwoDevices,
  syncBoth,
} from '#server/tests/guapwise-devices';
import type { TransactionEntity } from '#types/models';

// Weeks of use in a second: things people do, in an order nobody would write
// a test for. Always the same order for the same number, so a failure can be
// repeated. After every step the money still has to add up.

const MONTHS = ['2016-11', '2016-12', '2017-01', '2017-02'];

function makeUser(seed: number, name: string) {
  let state = seed;
  const below = (limit: number) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor((state / 2147483648) * limit);
  };
  const pick = <T>(list: readonly T[]): T => list[below(list.length)];
  const cents = () => 1 + below(20000);
  const date = () =>
    `${pick(MONTHS)}-${String(1 + below(28)).padStart(2, '0')}`;
  let made = 0;
  const newId = () => `${name}-${++made}`;

  const batch = (args: {
    added?: unknown[];
    updated?: unknown[];
    deleted?: unknown[];
  }) =>
    runHandler(
      handlers['transactions-batch-update'],
      args as Parameters<(typeof handlers)['transactions-batch-update']>[0],
    );
  const payments = async () =>
    (await budgetState()).transactions as TransactionEntity[];
  /** A payment that is there now, not a part of a split. */
  const somePayment = async () => {
    const all = (await payments()).filter(
      ({ is_parent, is_child }) => !is_parent && !is_child,
    );
    return all.length > 0 ? pick(all) : null;
  };

  const steps: Record<string, () => Promise<unknown>> = {
    pay: async () =>
      batch({
        added: [
          {
            id: newId(),
            account: pick(['bank', 'bank', 'savings']),
            amount: -cents(),
            payee: 'shop',
            category: pick([...EXPENSES, null]),
            date: date(),
          },
        ],
      }),
    earn: async () =>
      batch({
        added: [
          {
            id: newId(),
            account: 'bank',
            amount: cents() * 5,
            category: 'income',
            date: date(),
          },
        ],
      }),
    transfer: async () => {
      const outside = below(3) === 0;
      return batch({
        added: [
          {
            id: newId(),
            account: 'bank',
            amount: -cents(),
            payee: outside ? 'to-loan' : 'to-savings',
            category: outside ? pick(EXPENSES) : null,
            date: date(),
          },
        ],
      });
    },
    split: async () => {
      const id = newId();
      const parts = [cents(), cents()];
      const day = date();
      return batch({
        added: [
          {
            id,
            account: 'bank',
            amount: -parts[0] - parts[1],
            payee: 'shop',
            date: day,
            is_parent: true,
          },
          ...parts.map((amount, index) => ({
            id: `${id}-part-${index}`,
            account: 'bank',
            amount: -amount,
            payee: index === 1 && below(2) === 0 ? 'to-savings' : 'shop',
            category: pick(EXPENSES),
            date: day,
            is_child: true,
            parent_id: id,
          })),
        ],
      });
    },
    changeAmount: async () => {
      const payment = await somePayment();
      if (payment) {
        await batch({
          updated: [
            {
              id: payment.id,
              amount: Math.sign(payment.amount || 1) * cents(),
            },
          ],
        });
      }
    },
    changeCategoryAndDay: async () => {
      const payment = await somePayment();
      if (payment && !payment.transfer_id && payment.account !== 'loan') {
        await batch({
          updated: [{ id: payment.id, category: pick(EXPENSES), date: date() }],
        });
      }
    },
    changePayee: async () => {
      const payment = await somePayment();
      const payee = pick(['shop', 'to-savings', 'to-bank', 'to-loan']);
      if (payment && payee !== `to-${payment.account}`) {
        await batch({ updated: [{ id: payment.id, payee }] });
      }
    },
    remove: async () => {
      const all = (await payments()).filter(({ is_child }) => !is_child);
      if (all.length > 0) await batch({ deleted: [{ id: pick(all).id }] });
    },
    assign: async () =>
      runHandler(handlers['budget/budget-amount'], {
        category: pick(EXPENSES),
        month: pick(MONTHS),
        amount: cents(),
      }),
    move: async () => {
      const [from, to] = [pick(EXPENSES), pick([...EXPENSES, 'to-budget'])];
      if (from !== to) {
        await runHandler(handlers['budget/transfer-category'], {
          month: pick(MONTHS),
          amount: cents(),
          from,
          to,
          currencyCode: 'EUR',
        });
      }
    },
    quickFill: async () =>
      runHandler(handlers['guapwise/auto-assign'], {
        month: pick(MONTHS.slice(2)),
        option: pick([
          'spent-last-month',
          'average-assigned',
          'reset-available',
          'reset-assigned',
        ] as const),
      }),
    keepOverspending: async () =>
      runHandler(handlers['budget/set-carryover'], {
        startMonth: pick(MONTHS),
        category: pick(EXPENSES),
        flag: below(2) === 0,
      }),
    undo: async () => runHandler(handlers['undo']),
    redo: async () => runHandler(handlers['redo']),
  };

  return async () => {
    const step = pick(Object.keys(steps));
    await steps[step]();
    return step;
  };
}

afterEach(closeTestBudget);

describe('using the app at random', () => {
  it.each([1, 2, 3])(
    'never loses or invents a cent (%i)',
    async seed => {
      await openTestBudget();
      const doSomething = makeUser(seed, 'a');
      const done: string[] = [];
      for (let i = 0; i < 60; i++) {
        done.push(await doSomething());
        try {
          await expectEveryCentAccountedFor();
          await expectWholeTransfers();
        } catch (error) {
          throw new Error(`After ${done.join(', ')}`, { cause: error });
        }
      }
    },
    30000,
  );

  it.each([21, 22, 23, 24])(
    'always holds what accounts in two currencies are worth (%i)',
    async seed => {
      await openTestBudget();
      // The crash of June 2023: a third of the naira's value in two weeks
      await holdCurrency('savings', {
        '2016-10-03': 496.83,
        '2016-12-05': 574.97,
        '2016-12-12': 770.32,
        '2016-12-28': 830.39,
        '2017-01-16': 700,
      });
      const doSomething = makeUser(seed, 'a');
      const done: string[] = [];
      for (let i = 0; i < 60; i++) {
        done.push(await doSomething());
        try {
          await expectWorthAccountedFor();
        } catch (error) {
          throw new Error(`After ${done.join(', ')}`, { cause: error });
        }
      }
    },
    30000,
  );

  it.each([11, 12, 13])(
    'gives the same budget on two devices (%i)',
    async seed => {
      await openTestBudget();
      await startTwoDevices();
      try {
        const people = {
          laptop: makeUser(seed, 'l'),
          phone: makeUser(seed * 7, 'p'),
        };
        for (let round = 0; round < 6; round++) {
          for (const device of ['laptop', 'phone'] as const) {
            await on(device, async () => {
              for (let i = 0; i < 5; i++) await people[device]();
            });
          }
          await syncBoth();
          const seen = await on('laptop', async () => {
            await expectEveryCentAccountedFor();
            await expectWholeTransfers();
            return budgetState();
          });
          await on('phone', async () =>
            expect(await budgetState()).toEqual(seen),
          );
        }
      } finally {
        stopTwoDevices();
      }
    },
    30000,
  );
});

/** Every transfer has its other half, for the opposite amount. */
async function expectWholeTransfers() {
  const { transactions } = await budgetState();
  const all = transactions as TransactionEntity[];
  const byId = new Map(all.map(row => [row.id, row]));
  for (const row of all) {
    if (!row.transfer_id) continue;
    expect(byId.get(row.transfer_id)).toMatchObject({
      transfer_id: row.id,
      amount: -row.amount,
      payee: `to-${row.account}`,
    });
  }
  expect(await liveExpenses()).toHaveLength(EXPENSES.length);
}
