import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import {
  createSchedule,
  postTransactionForSchedule,
  app as schedulesApp,
} from '#server/schedules/app';
import { loadRules } from '#server/transactions/transaction-rules';

import { createPayee } from './payees';
import { reconcileTransactions } from './sync';

/** A device that has the accounts, but not what the other one just added. */
async function openDevice() {
  await schedulesApp.stopServices();
  await global.emptyDatabase()();
  await loadMappings();
  await loadRules();
  schedulesApp.startServices();
  for (const id of ['lcl', 'savings']) {
    await db.insertAccount({ id, name: id });
    await db.insertPayee({ id: `to-${id}`, name: '', transfer_acct: id });
  }
}

afterEach(() => schedulesApp.stopServices());

const entry = (
  transactionId: string,
  amount: number,
  payeeName = 'Bakery',
) => ({
  transactionId,
  date: '2026-12-28',
  payeeName,
  booked: true,
  transactionAmount: { amount: String(amount), currency: 'EUR' },
});

const bankSync = (
  entries: Array<ReturnType<typeof entry>>,
  options: { reimportDeleted?: boolean } = {},
) =>
  reconcileTransactions('lcl', entries, {
    isBankSyncAccount: true,
    strictIdChecking: false,
    ...options,
  });

const line = (payeeName: string, amount: number) => ({
  account: 'lcl',
  date: '2026-12-28',
  payee_name: payeeName,
  imported_payee: payeeName,
  amount,
});
const FILE = [line('Café', -450), line('Café', -450), line('Rent', -61200)];

const fileImport = (lines: Array<ReturnType<typeof line>>) =>
  reconcileTransactions('lcl', lines);

async function idsOf(table: 'transactions' | 'payees') {
  const rows = await db.all<{ id: string }>(
    `SELECT id FROM ${table} WHERE tombstone = 0 ORDER BY id`,
  );
  return rows.map(row => row.id);
}

/** Does the same on two devices and gives what each ends up with. */
async function onBothDevices(work: () => Promise<unknown>) {
  const results = [];
  for (let device = 0; device < 2; device++) {
    await openDevice();
    await work();
    results.push({
      transactions: await idsOf('transactions'),
      payees: await idsOf('payees'),
    });
  }
  return results;
}

describe('two devices doing the same by themselves', () => {
  it('adds a bank payment and its new payee once', async () => {
    const [laptop, phone] = await onBothDevices(() =>
      bankSync([entry('a', -4.5), entry('b', -4.5), entry('c', -9, 'Cinema')]),
    );
    expect(laptop.transactions).toHaveLength(3);
    expect(laptop.payees).toHaveLength(4);
    expect(phone).toEqual(laptop);
  });

  it('brings in the same bank file once, two equal coffees included', async () => {
    const [laptop, phone] = await onBothDevices(() => fileImport(FILE));
    expect(laptop.transactions).toHaveLength(3);
    expect(phone).toEqual(laptop);
  });

  it('adds the other half of a transfer once', async () => {
    const [laptop, phone] = await onBothDevices(async () => {
      const id = await db.newTransactionId(['bank', 'lcl', 'move']);
      const { batchUpdateTransactions } = await import('#server/transactions');
      await batchUpdateTransactions({
        added: [
          {
            id,
            account: 'lcl',
            date: '2026-12-28',
            amount: -5000,
            payee: 'to-savings',
          },
        ],
      });
    });
    expect(laptop.transactions).toHaveLength(2);
    expect(phone).toEqual(laptop);
  });

  it('pays an automatic bill once', async () => {
    const [laptop, phone] = await onBothDevices(async () => {
      const payee = await createPayee('Landlord');
      const id = await createSchedule({
        schedule: { id: 'rent', posts_transaction: true },
        conditions: [
          { op: 'is', field: 'payee', value: payee },
          { op: 'is', field: 'account', value: 'lcl' },
          { op: 'is', field: 'amount', value: -70000 },
          { op: 'is', field: 'date', value: '2026-12-28' },
        ],
      });
      await postTransactionForSchedule({ id });
    });
    expect(laptop.transactions).toHaveLength(1);
    expect(phone).toEqual(laptop);
  });
});

describe('ids that were used before', () => {
  beforeEach(openDevice);

  it('keeps two payments the bank gives the same id', async () => {
    await bankSync([entry('same', -4.5), entry('same', -9)]);
    expect(await idsOf('transactions')).toHaveLength(2);
  });

  it('adds a third equal coffee from a later file', async () => {
    await fileImport(FILE);
    await fileImport([...FILE, FILE[0]]);
    expect(await idsOf('transactions')).toHaveLength(4);
  });

  it('brings a file back in after its payments were deleted', async () => {
    const { added } = await fileImport(FILE);
    for (const id of added) {
      await db.deleteTransaction({ id });
    }
    await fileImport(FILE);
    expect(await idsOf('transactions')).toHaveLength(3);
  });

  it('brings a deleted payment back as a new one when asked to', async () => {
    const { added } = await bankSync([entry('a', -4.5)]);
    await db.deleteTransaction({ id: added[0] });

    const again = await bankSync([entry('a', -4.5)], { reimportDeleted: true });
    expect(again.added).toHaveLength(1);
    expect(again.added).not.toEqual(added);
    expect(await idsOf('transactions')).toEqual(again.added);
  });

  it('leaves out what is empty, so the other device keeps its own', async () => {
    const { added } = await bankSync([entry('a', -4.5)]);
    const columns = await db.all<{ column: string }>(
      'SELECT column FROM messages_crdt WHERE row = ?',
      added,
    );
    expect(columns.map(({ column }) => column)).not.toContain('category');
  });
});
