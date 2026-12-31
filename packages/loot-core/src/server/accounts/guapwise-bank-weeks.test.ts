import * as asyncStorage from '#platform/server/asyncStorage';
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { runHandler } from '#server/mutators';
import { app as schedulesApp } from '#server/schedules/app';
import { handlers as server } from '#server/tests/mockSyncServer';
import { batchUpdateTransactions } from '#server/transactions';
import { loadRules } from '#server/transactions/transaction-rules';
import type { TransactionEntity } from '#types/models';

import { app as accountsApp } from './app';

// Two linked accounts and a pretend bank, synced again and again while
// things happen on both sides. What GuapWise holds must stay what the bank
// says: nothing twice, nothing missing, nothing back that was deleted.

type Entry = {
  id: string;
  date: string;
  /** Cents. */
  amount: number;
  name: string;
  pending?: boolean;
};

const bank: Record<string, Entry[]> = {};
const OPENING = 100000;

const booked = (accountId: string) =>
  OPENING + bank[accountId].reduce((total, entry) => total + entry.amount, 0);

beforeEach(async () => {
  await global.emptyDatabase()();
  await loadMappings();
  await loadRules();
  schedulesApp.startServices();
  vi.mocked(asyncStorage.getItem).mockResolvedValue('test-token');
  vi.mocked(asyncStorage.multiGet).mockResolvedValue({
    'user-id': 'user',
    'user-key': 'key',
  });
  await db.insertCategoryGroup({ id: 'group', name: 'Group' });
  await db.insertCategory({ id: 'food', name: 'Food', cat_group: 'group' });
  for (const id of ['daily', 'savings']) {
    db.runQuery(
      'INSERT INTO banks (id, bank_id, name, tombstone) VALUES (?, ?, ?, 0)',
      [`bank-${id}`, `eb-${id}`, 'Pretend Bank'],
    );
    await db.insertAccount({
      id,
      name: id,
      account_id: `eb-${id}`,
      bank: `bank-${id}`,
      account_sync_source: 'enableBanking',
    });
    await db.insertPayee({ id: `to-${id}`, name: '', transfer_acct: id });
    bank[`eb-${id}`] = [];
  }
  bank['eb-daily'] = [
    { id: 'd1', date: '2016-12-20', amount: -450, name: 'Bakery' },
    { id: 'd2', date: '2016-12-20', amount: -450, name: 'Bakery' },
    { id: 'd3', date: '2016-12-28', amount: -6120, name: 'Supermarket' },
  ];
  bank['eb-savings'] = [
    { id: 's1', date: '2016-12-02', amount: 5000, name: 'Interest' },
  ];

  (server as Record<string, unknown>)['/enablebanking/transactions'] = ({
    accountId,
    account_id,
  }: {
    accountId?: string;
    account_id?: string;
  }) => {
    const id = accountId ?? account_id ?? '';
    const all = [...bank[id]]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map(entry => ({
        transactionId: entry.id,
        date: entry.date,
        payeeName: entry.name,
        booked: !entry.pending,
        transactionAmount: {
          amount: (entry.amount / 100).toFixed(2),
          currency: 'EUR',
        },
      }));
    return {
      transactions: {
        all,
        booked: all.filter(entry => entry.booked),
        pending: all.filter(entry => !entry.booked),
      },
      balances: [],
      startingBalance: booked(id),
    };
  };
  await sync();
});

afterEach(async () => {
  delete (server as Record<string, unknown>)['/enablebanking/transactions'];
  await schedulesApp.stopServices();
});

async function sync() {
  const { errors } = await runHandler(
    accountsApp.handlers['accounts-bank-sync'],
    { ids: ['daily', 'savings'] },
  );
  expect(errors).toEqual([]);
}

const entries = (account: string) =>
  db.all<{
    id: string;
    amount: number;
    payee: string;
    category: string | null;
    cleared: number;
    transfer_id: string | null;
    imported_id: string | null;
  }>(
    `SELECT * FROM v_transactions
     WHERE account = ? AND starting_balance_flag = 0 ORDER BY date, id`,
    [account],
  );

const find = async (importedId: string) =>
  (await entries('daily')).find(entry => entry.imported_id === importedId)!;

async function expectSameAsBank() {
  for (const id of ['daily', 'savings']) {
    const row = await db.first<{ balance: number }>(
      `SELECT SUM(amount) AS balance FROM v_transactions
       WHERE account = ? AND is_parent = 0`,
      [id],
    );
    expect({ id, balance: row?.balance }).toEqual({
      id,
      balance: booked(`eb-${id}`),
    });
  }
}

const change = (id: string, fields: Partial<TransactionEntity>) =>
  batchUpdateTransactions({
    updated: [{ id, ...fields } as TransactionEntity],
  });

describe('syncing with the bank again and again', () => {
  it('adds each payment once, two equal ones on a day included', async () => {
    expect(await entries('daily')).toHaveLength(3);
    await sync();
    await sync();
    expect(await entries('daily')).toHaveLength(3);
    bank['eb-daily'].push({
      id: 'd4',
      date: '2016-12-30',
      amount: -450,
      name: 'Bakery',
    });
    await sync();
    expect(await entries('daily')).toHaveLength(4);
    await expectSameAsBank();
  });

  it('keeps what the user chose', async () => {
    const market = await find('d3');
    await change(market.id, { category: 'food', notes: 'party' });
    await sync();
    expect(await find('d3')).toMatchObject({
      id: market.id,
      category: 'food',
      notes: 'party',
    });
  });

  it('counts a card payment once while it goes from pending to booked', async () => {
    const hold: Entry = {
      id: 'hold',
      date: '2016-12-30',
      amount: -2000,
      name: 'Fuel station',
      pending: true,
    };
    bank['eb-daily'].push(hold);
    await sync();
    expect(await find('hold')).toMatchObject({ amount: -2000, cleared: 0 });
    await change((await find('hold')).id, { category: 'food' });

    // Booked under the same id
    hold.pending = false;
    await sync();
    expect(await find('hold')).toMatchObject({ category: 'food', cleared: 1 });
    expect(await entries('daily')).toHaveLength(4);
    await expectSameAsBank();
  });

  it('counts it once too when it is booked under another id or amount', async () => {
    bank['eb-daily'].push(
      {
        id: 'hold-1',
        date: '2016-12-30',
        amount: -15000,
        name: 'Hotel',
        pending: true,
      },
      {
        id: 'hold-2',
        date: '2016-12-30',
        amount: -900,
        name: 'Cinema',
        pending: true,
      },
    );
    await sync();
    bank['eb-daily'].splice(-2);
    bank['eb-daily'].push(
      { id: 'h1', date: '2016-12-31', amount: -13250, name: 'Hotel' },
      { id: 'h2', date: '2016-12-31', amount: -900, name: 'Cinema' },
    );
    await sync();
    expect(await entries('daily')).toHaveLength(5);
    await expectSameAsBank();
    await sync();
    await expectSameAsBank();
  });

  it('recognises a payment typed in before the bank had it', async () => {
    await batchUpdateTransactions({
      added: [
        {
          id: 'typed',
          account: 'daily',
          date: '2016-12-29',
          amount: -3300,
          payee: await db.insertPayee({ name: 'Bookshop' }),
          category: 'food',
        } as TransactionEntity,
      ],
    });
    bank['eb-daily'].push({
      id: 'd5',
      date: '2016-12-31',
      amount: -3300,
      name: 'Bookshop',
    });
    await sync();
    expect(await find('d5')).toMatchObject({ id: 'typed', category: 'food' });
    expect(await entries('daily')).toHaveLength(4);
    await expectSameAsBank();
  });

  it('never brings back what was deleted', async () => {
    await batchUpdateTransactions({
      deleted: [{ id: (await find('d1')).id }],
    });
    for (let i = 0; i < 3; i++) await sync();
    const left = await entries('daily');
    expect(left.map(entry => entry.imported_id)).toEqual(['d2', 'd3']);
  });

  it('makes one transfer of the two halves the banks report', async () => {
    const [payee] = await db.all<{ id: string }>(
      "SELECT id FROM payees WHERE transfer_acct = 'savings'",
    );
    bank['eb-daily'].push({
      id: 'out',
      date: '2016-12-30',
      amount: -20000,
      name: 'To savings',
    });
    await sync();
    // Marked by hand before the other bank has it: the half is added...
    await change((await find('out')).id, { payee: payee.id });
    expect(await entries('savings')).toHaveLength(2);
    // ...and is the one the bank then reports
    bank['eb-savings'].push({
      id: 'in',
      date: '2016-12-31',
      amount: 20000,
      name: 'From daily account',
    });
    await sync();
    await sync();
    const savings = await entries('savings');
    expect(savings).toHaveLength(2);
    expect(savings[1]).toMatchObject({
      imported_id: 'in',
      transfer_id: (await find('out')).id,
    });
    await expectSameAsBank();
  });

  it('keeps a split whole when the bank sends the payment again', async () => {
    const market = await find('d3');
    await batchUpdateTransactions({
      updated: [
        { id: market.id, is_parent: true, category: null },
      ] as unknown as TransactionEntity[],
      added: [-4000, -2120].map((amount, index) => ({
        id: `part-${index}`,
        account: 'daily',
        date: '2016-12-28',
        amount,
        is_child: true,
        parent_id: market.id,
        category: 'food',
      })) as TransactionEntity[],
    });
    await sync();
    await sync();
    const parts = (await entries('daily')).filter(entry =>
      entry.id.startsWith('part-'),
    );
    expect(parts.map(part => part.amount)).toEqual([-4000, -2120]);
    expect(await entries('daily')).toHaveLength(5);
    await expectSameAsBank();
  });
});
