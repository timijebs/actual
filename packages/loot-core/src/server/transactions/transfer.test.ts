// @ts-strict-ignore
import { expectSnapshotWithDiffer } from '#mocks/util';
import * as db from '#server/db';

import * as transfer from './transfer';

beforeEach(global.emptyDatabase());

function getAllTransactions() {
  return db.all<db.DbViewTransaction & { payee_name: db.DbPayee['name'] }>(
    `SELECT t.*, p.name as payee_name
       FROM v_transactions t
       LEFT JOIN payees p ON p.id = t.payee
       ORDER BY date DESC, amount DESC, id
     `,
  );
}

async function prepareDatabase() {
  await db.insertCategoryGroup({ id: 'group1', name: 'group1', is_income: 0 });
  await db.insertCategory({
    id: '1',
    name: 'cat1',
    cat_group: 'group1',
    is_income: 0,
  });
  await db.insertAccount({ id: 'one', name: 'one' });
  await db.insertAccount({ id: 'two', name: 'two' });
  await db.insertAccount({ id: 'three', name: 'three', offbudget: 1 });
  await db.insertPayee({ name: '', transfer_acct: 'one' });
  await db.insertPayee({ name: '', transfer_acct: 'two' });
  await db.insertPayee({
    name: '',
    transfer_acct: 'three',
  });
}

type Transaction = {
  account: string;
  amount: number;
  category?: string;
  date: string;
  id?: string;
  notes?: string;
  payee: string;
  transfer_id?: string;
  is_parent?: boolean;
  is_child?: boolean;
  parent_id?: string;
};

describe('Transfer', () => {
  test('transfers are properly inserted/updated/deleted', async () => {
    await prepareDatabase();

    let transaction: Transaction = {
      account: 'one',
      amount: 5000,
      payee: await db.insertPayee({ name: 'Non-transfer' }),
      date: '2017-01-01',
    };
    await db.insertTransaction(transaction);
    await transfer.onInsert(transaction);

    const differ = expectSnapshotWithDiffer(await getAllTransactions());

    const transferTwo = await db.first<db.DbPayee>(
      "SELECT * FROM payees WHERE transfer_acct = 'two'",
    );
    const transferThree = await db.first<db.DbPayee>(
      "SELECT * FROM payees WHERE transfer_acct = 'three'",
    );

    transaction = {
      account: 'one',
      amount: 5000,
      payee: transferTwo.id,
      date: '2017-01-01',
    };
    transaction.id = await db.insertTransaction(transaction);
    await transfer.onInsert(transaction);
    differ.expectToMatchDiff(await getAllTransactions());

    // Fill the transaction out
    transaction = await db.getTransaction(transaction.id);
    expect(transaction.transfer_id).toBeDefined();

    transaction = {
      ...transaction,
      date: '2017-01-05',
      notes: 'This is a note',
    };
    await db.updateTransaction(transaction);
    await transfer.onUpdate(transaction);
    differ.expectToMatchDiff(await getAllTransactions());

    transaction = {
      ...transaction,
      payee: transferThree.id,
    };
    await db.updateTransaction(transaction);
    await transfer.onUpdate(transaction);
    differ.expectToMatchDiff(await getAllTransactions());

    transaction = {
      ...transaction,
      payee: await db.insertPayee({ name: 'Not transferred anymore' }),
    };
    await db.updateTransaction(transaction);
    await transfer.onUpdate(transaction);
    differ.expectToMatchDiff(await getAllTransactions());

    // Make sure it's not a linked transaction anymore
    transaction = await db.getTransaction(transaction.id);
    expect(transaction.transfer_id).toBeNull();

    // Re-transfer it
    transaction = {
      ...transaction,
      payee: transferTwo.id,
    };
    await db.updateTransaction(transaction);
    await transfer.onUpdate(transaction);
    differ.expectToMatchDiff(await getAllTransactions());

    transaction = await db.getTransaction(transaction.id);
    expect(transaction.transfer_id).toBeDefined();

    await db.deleteTransaction(transaction);
    await transfer.onDelete(transaction);
    differ.expectToMatchDiff(await getAllTransactions());
  });

  test('transfers are properly de-categorized', async () => {
    await prepareDatabase();

    const transferTwo = await db.first<db.DbPayee>(
      "SELECT * FROM payees WHERE transfer_acct = 'two'",
    );
    const transferThree = await db.first<db.DbPayee>(
      "SELECT * FROM payees WHERE transfer_acct = 'three'",
    );

    let transaction: Transaction = {
      account: 'one',
      amount: 5000,
      payee: await db.insertPayee({ name: 'Non-transfer' }),
      date: '2017-01-01',
      category: '1',
    };
    transaction.id = await db.insertTransaction(transaction);
    await transfer.onInsert(transaction);

    const differ = expectSnapshotWithDiffer(await getAllTransactions());

    transaction = {
      ...(await db.getTransaction(transaction.id)),
      payee: transferThree.id,
      notes: 'hi',
    };
    await db.updateTransaction(transaction);
    await transfer.onUpdate(transaction);
    differ.expectToMatchDiff(await getAllTransactions());

    transaction = {
      ...(await db.getTransaction(transaction.id)),
      payee: transferTwo.id,
    };
    await db.updateTransaction(transaction);
    await transfer.onUpdate(transaction);
    differ.expectToMatchDiff(await getAllTransactions());
  });

  test('split transfers are retained on child transactions', async () => {
    // test: first add a txn having a transfer acct payee
    // then mark it as `is_parent` and add a child txn
    // the child txn should have a different transfer acct payee
    // and `is_child` set to true
    await prepareDatabase();

    const [transferOne, transferTwo] = await Promise.all([
      db.first<db.DbPayee>("SELECT * FROM payees WHERE transfer_acct = 'one'"),
      db.first<db.DbPayee>("SELECT * FROM payees WHERE transfer_acct = 'two'"),
    ]);

    let parent: Transaction = {
      account: 'one',
      amount: 5000,
      payee: transferTwo.id,
      date: '2017-01-01',
    };
    parent.id = await db.insertTransaction(parent);
    await transfer.onInsert(parent);
    parent = await db.getTransaction(parent.id);

    const differ = expectSnapshotWithDiffer(await getAllTransactions());

    // mark the txn as parent
    await db.updateTransaction({ id: parent.id, is_parent: true });
    await transfer.onUpdate(parent);
    differ.expectToMatchDiff(await getAllTransactions());

    // add a child txn
    let child: Transaction = {
      account: 'one',
      amount: 2000,
      payee: transferOne.id,
      date: '2017-01-01',
      is_child: true,
      parent_id: parent.id,
    };
    child.id = await db.insertTransaction(child);
    await transfer.onInsert(child);
    differ.expectToMatchDiff(await getAllTransactions());

    // ensure that the child txn has the correct transfer acct payee
    child = await db.getTransaction(child.id);
    expect(child.transfer_id).not.toBe(parent.transfer_id);
    expect(child.payee).toBe(transferOne.id);
  });

  test('a transfer links to the other half already in the other account', async () => {
    await prepareDatabase();
    const transferTwo = await db.first<db.DbPayee>(
      "SELECT * FROM payees WHERE transfer_acct = 'two'",
    );
    const bank = await db.insertPayee({ name: 'Top-up from one' });

    // The bank already brought in the money arriving in account two
    const arrivedId = await db.insertTransaction({
      account: 'two',
      amount: 5000,
      payee: bank,
      date: '2017-01-03',
      imported_id: 'bank-1',
      cleared: true,
    });

    const transaction: Transaction = {
      account: 'one',
      amount: -5000,
      payee: transferTwo.id,
      date: '2017-01-01',
    };
    transaction.id = await db.insertTransaction(transaction);
    await transfer.onInsert(transaction);

    const all = await getAllTransactions();
    // No second copy in account two
    expect(all.filter(t => t.account === 'two')).toHaveLength(1);
    const arrived = await db.getTransaction(arrivedId);
    const sent = await db.getTransaction(transaction.id);
    expect(sent.transfer_id).toBe(arrivedId);
    expect(arrived.transfer_id).toBe(transaction.id);
    expect(arrived.cleared).toBe(true);
    expect(arrived.date).toBe('2017-01-03');
  });

  test('a transfer adds the other half when nothing matches', async () => {
    await prepareDatabase();
    const transferTwo = await db.first<db.DbPayee>(
      "SELECT * FROM payees WHERE transfer_acct = 'two'",
    );
    const shop = await db.insertPayee({ name: 'Shop' });
    // Too far away, and the wrong direction
    await db.insertTransaction({
      account: 'two',
      amount: 5000,
      payee: shop,
      date: '2017-01-20',
    });
    await db.insertTransaction({
      account: 'two',
      amount: -5000,
      payee: shop,
      date: '2017-01-02',
    });

    const transaction: Transaction = {
      account: 'one',
      amount: -5000,
      payee: transferTwo.id,
      date: '2017-01-01',
    };
    transaction.id = await db.insertTransaction(transaction);
    await transfer.onInsert(transaction);

    const all = await getAllTransactions();
    expect(all.filter(t => t.account === 'two')).toHaveLength(3);
  });

  test('GuapWise: a transfer to an account in another currency converts', async () => {
    await prepareDatabase();
    await db.insert('preferences', { id: 'defaultCurrencyCode', value: 'EUR' });
    await db.insert('preferences', {
      id: 'guapwise-account-currency-three',
      value: JSON.stringify({ code: 'NGN', rate: null }),
    });
    await db.insert('preferences', {
      id: 'guapwise-fx-NGN',
      value: JSON.stringify({
        base: 'EUR',
        fetched: '2017-01-10',
        rates: { '2017-01-01': 1500 },
      }),
    });
    const transferThree = await db.first<db.DbPayee>(
      "SELECT * FROM payees WHERE transfer_acct = 'three'",
    );

    // 100.00 EUR sent from "one" arrives as 150,000.00 NGN in "three"
    let transaction: Transaction = {
      account: 'one',
      amount: -10000,
      payee: transferThree.id,
      date: '2017-01-03',
    };
    transaction.id = await db.insertTransaction(transaction);
    await transfer.onInsert(transaction);
    transaction = await db.getTransaction(transaction.id);
    let other = await db.getTransaction(transaction.transfer_id);
    expect(other.amount).toBe(15000000);

    // Sending 200.00 EUR instead moves the naira side to the rate
    transaction = { ...transaction, amount: -20000 };
    await db.updateTransaction(transaction);
    await transfer.onUpdate(transaction, {
      id: transaction.id,
      amount: -20000,
    });
    other = await db.getTransaction(transaction.transfer_id);
    expect(other.amount).toBe(30000000);

    // Correcting the naira received leaves the euros sent alone
    other = { ...other, amount: 29500000 };
    await db.updateTransaction(other);
    await transfer.onUpdate(other, { id: other.id, amount: 29500000 });
    transaction = await db.getTransaction(transaction.id);
    expect(transaction.amount).toBe(-20000);

    // A note on the euro side keeps the corrected naira amount
    transaction = { ...transaction, notes: 'Bamboo top-up' };
    await db.updateTransaction(transaction);
    await transfer.onUpdate(transaction, {
      id: transaction.id,
      notes: 'Bamboo top-up',
    });
    other = await db.getTransaction(transaction.transfer_id);
    expect(other.amount).toBe(29500000);
  });

  test('GuapWise: links the other half a bank brought in, in its currency', async () => {
    await prepareDatabase();
    await db.insert('preferences', { id: 'defaultCurrencyCode', value: 'NGN' });
    await db.insert('preferences', {
      id: 'guapwise-account-currency-two',
      value: JSON.stringify({ code: 'EUR', rate: 1 / 1500, base: 'NGN' }),
    });
    const transferTwo = await db.first<db.DbPayee>(
      "SELECT * FROM payees WHERE transfer_acct = 'two'",
    );
    // The bank gave 98.10 euros for 150,000 naira, and something else came in
    await db.insertTransaction({
      id: 'arrived',
      account: 'two',
      amount: 9810,
      date: '2017-01-04',
      imported_id: 'bank-1',
    });
    await db.insertTransaction({
      id: 'salary',
      account: 'two',
      amount: 200000,
      date: '2017-01-04',
      imported_id: 'bank-2',
    });
    const id = await db.insertTransaction({
      account: 'one',
      amount: -15000000,
      payee: transferTwo.id,
      date: '2017-01-03',
    });
    await transfer.onInsert(await db.getTransaction(id));

    const sent = await db.getTransaction(id);
    expect(sent.transfer_id).toBe('arrived');
    expect((await db.getTransaction('arrived')).amount).toBe(9810);

    // Changing what left moves what arrived to the rate of the day
    const changed = { ...sent, amount: -30000000 };
    await db.updateTransaction(changed);
    await transfer.onUpdate(changed, { id, amount: -30000000 });
    expect((await db.getTransaction('arrived')).amount).toBe(20000);

    // Correcting what arrived never changes what left
    const arrived = await db.getTransaction('arrived');
    await db.updateTransaction({ ...arrived, amount: 19500 });
    await transfer.onUpdate(
      { ...arrived, amount: 19500 },
      { id: 'arrived', amount: 19500 },
    );
    expect((await db.getTransaction(id)).amount).toBe(-30000000);
  });
});
