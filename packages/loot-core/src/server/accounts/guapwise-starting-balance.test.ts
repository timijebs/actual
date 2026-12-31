import * as db from '#server/db';

import { keepStartingBalance } from './guapwise-starting-balance';

beforeEach(global.emptyDatabase());

async function balance() {
  const row = await db.first<{ total: number }>(
    'SELECT SUM(amount) AS total FROM transactions WHERE tombstone = 0 AND isChild = 0',
  );
  return row?.total;
}

async function add(id: string, amount: number, date: string) {
  await db.insertTransaction({ id, account: 'bank', amount, date });
}

describe('keepStartingBalance', () => {
  beforeEach(async () => {
    await db.insertAccount({ id: 'bank', name: 'Bank' });
    await db.insertTransaction({
      id: 'start',
      account: 'bank',
      amount: 150000,
      date: '2026-12-30',
      starting_balance_flag: true,
    });
  });

  test('takes older payments out of the starting balance', async () => {
    await add('rent', -70000, '2026-12-01');
    await add('pay', 200000, '2026-12-05');
    await add('today', -1000, '2026-12-30');
    await keepStartingBalance('bank', ['rent', 'pay', 'today']);

    expect(await balance()).toBe(150000);
    const start = await db.getTransaction('start');
    expect(start).toMatchObject({ amount: 21000, date: '2026-12-01' });
  });

  test('leaves newer payments and ones that were there already alone', async () => {
    await add('typed', -500, '2026-12-20');
    await add('later', -4000, '2027-01-02');
    await keepStartingBalance('bank', ['later']);

    expect(await balance()).toBe(145500);
    const start = await db.getTransaction('start');
    expect(start).toMatchObject({ amount: 150000, date: '2026-12-30' });
  });

  test('does nothing for an account that started at zero', async () => {
    await db.insertAccount({ id: 'empty', name: 'Empty' });
    await db.insertTransaction({
      id: 'old',
      account: 'empty',
      amount: -4000,
      date: '2026-11-02',
    });
    await keepStartingBalance('empty', ['old']);
    expect(await balance()).toBe(146000);
  });
});
