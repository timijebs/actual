import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { createSchedule, app as schedulesApp } from '#server/schedules/app';
import { batchUpdateTransactions } from '#server/transactions';
import { loadRules } from '#server/transactions/transaction-rules';
import * as monthUtils from '#shared/months';

import { app as accountsApp } from './app';
import {
  findBillPayments,
  linkBillPayments,
  settleBankEntries,
} from './guapwise-smart-sync';
import { reconcileTransactions } from './sync';

const TODAY = '2026-12-30';

vi.mock('#shared/months', async () => ({
  ...(await vi.importActual('#shared/months')),
  currentDay: vi.fn(),
  currentMonth: vi.fn(),
}));

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`), toFake: ['Date'] });
  vi.mocked(monthUtils.currentDay).mockReturnValue(TODAY);
  vi.mocked(monthUtils.currentMonth).mockReturnValue('2026-12');
  await global.emptyDatabase()();
  await loadMappings();
  await loadRules();
  // Keeps the payee, account and amount of bills readable
  schedulesApp.startServices();

  await db.insertCategoryGroup({ id: 'group', name: 'Group' });
  for (const id of ['food', 'software']) {
    await db.insertCategory({ id, name: id, cat_group: 'group' });
  }
  for (const [id, name] of [
    ['lcl', 'LCL'],
    ['rev', 'Revolut'],
  ]) {
    await db.insertAccount({ id, name, account_sync_source: 'enableBanking' });
    await db.insertPayee({ id: `to-${id}`, name: '', transfer_acct: id });
  }
});

afterEach(async () => {
  await schedulesApp.stopServices();
  vi.useRealTimers();
});

/** One bank sync of an account, with entries as Enable Banking sends them. */
async function bankSync(
  account: string,
  entries: Array<[id: string, date: string, amount: number, name: string]>,
) {
  const { added } = await reconcileTransactions(
    account,
    entries.map(([transactionId, date, amount, payeeName]) => ({
      transactionId,
      date,
      payeeName,
      booked: true,
      transactionAmount: { amount: String(amount), currency: 'EUR' },
    })),
    { isBankSyncAccount: true, strictIdChecking: false },
  );
  return settleBankEntries(added);
}

function byBankId(id: string) {
  return db.first<db.DbViewTransaction & { payee_name: string | null }>(
    `SELECT t.*, p.name AS payee_name FROM v_transactions t
     LEFT JOIN payees p ON p.id = t.payee WHERE t.imported_id = ?`,
    [id],
  );
}

describe('settleBankEntries', () => {
  it('repeats the name and category chosen before', async () => {
    await bankSync('lcl', [
      ['1', '2026-12-10', -20, 'CARTE 09/12 AUCHAN 1503 CB*98'],
    ]);
    const payee = await db.insertPayee({ name: 'Auchan' });
    const first = await byBankId('1');
    await batchUpdateTransactions({
      updated: [{ id: first!.id, payee, category: 'food' }],
    });

    const result = await bankSync('lcl', [
      ['2', '2026-12-28', -35, 'CARTE 27/12 AUCHAN 1503 CB*98'],
      ['3', '2026-12-28', -12, 'CARTE 27/12 SNCF CB*98'],
    ]);
    expect(result).toEqual({ bills: 0, transfers: 0, categories: 1 });
    expect(await byBankId('2')).toMatchObject({
      payee_name: 'Auchan',
      category: 'food',
    });
    expect(await byBankId('3')).toMatchObject({ category: null });
  });

  it('links a transfer once both banks have reported it', async () => {
    await bankSync('lcl', [['out', '2026-12-26', -50, 'CB REVOLUT**1234*']]);
    expect((await byBankId('out'))!.transfer_id).toBe(null);

    const result = await bankSync('rev', [
      ['in', '2026-12-28', 50, 'Top-up by *9846'],
    ]);
    expect(result.transfers).toBe(1);
    const out = await byBankId('out');
    const into = await byBankId('in');
    expect(out).toMatchObject({ payee: 'to-rev', transfer_id: into!.id });
    expect(into).toMatchObject({ payee: 'to-lcl', transfer_id: out!.id });
    expect(await db.all('SELECT id FROM v_transactions')).toHaveLength(2);
  });

  it('keeps the bank entry when a transfer is unlinked by hand', async () => {
    await bankSync('lcl', [['out', '2026-12-28', -50, 'CB REVOLUT**1234*']]);
    await bankSync('rev', [['in', '2026-12-28', 50, 'Top-up by *9846']]);
    const payee = await db.insertPayee({ name: 'Someone' });
    const out = await byBankId('out');
    await batchUpdateTransactions({ updated: [{ id: out!.id, payee }] });

    expect(await byBankId('out')).toMatchObject({ payee, transfer_id: null });
    expect(await byBankId('in')).toMatchObject({
      payee_name: 'Top-up by *9846',
      transfer_id: null,
    });
    // The next sync leaves that choice alone
    const again = await bankSync('rev', [
      ['in', '2026-12-28', 50, 'Top-up by *9846'],
    ]);
    expect(again.transfers).toBe(0);
    expect((await byBankId('in'))!.transfer_id).toBe(null);
  });

  it('leaves no half transfer when a bank link is removed with its entries', async () => {
    const bank = await db.insertWithUUID('banks', { bank_id: 'b', name: 'B' });
    await db.update('accounts', { id: 'lcl', bank });
    const out: [string, string, number, string] = [
      'out',
      '2026-12-28',
      -50,
      'CB REVOLUT**1234*',
    ];
    await bankSync('lcl', [out]);
    await bankSync('rev', [['in', '2026-12-28', 50, 'Top-up by *9846']]);

    await accountsApp.handlers['account-unlink']({
      id: 'lcl',
      removeImported: true,
    });
    expect(await byBankId('out')).toBeFalsy();
    expect(await byBankId('in')).toMatchObject({
      payee_name: 'Top-up by *9846',
      transfer_id: null,
    });

    // Linking the bank again brings the entry back, and the transfer with it
    expect((await bankSync('lcl', [out])).transfers).toBe(1);
    expect((await byBankId('out'))!.transfer_id).toBe(
      (await byBankId('in'))!.id,
    );
  });

  async function bill(name: string, amount: number, date: string) {
    const payee = await db.insertPayee({ name });
    return createSchedule({
      schedule: { name, posts_transaction: false },
      conditions: [
        { op: 'is', field: 'payee', value: payee },
        { op: 'is', field: 'account', value: 'lcl' },
        { op: 'is', field: 'amount', value: amount },
        {
          op: 'isapprox',
          field: 'date',
          value: { start: date, frequency: 'monthly', interval: 1 },
        },
      ],
    });
  }

  function dueDate(id: string) {
    return db.first<{ next_date: number }>(
      'SELECT next_date FROM v_schedules WHERE id = ?',
      [id],
    );
  }

  /** As if it was made earlier and nothing paid it since. */
  async function missBill(id: string, date: number) {
    const row = await db.first<{ id: string }>(
      'SELECT id FROM schedules_next_date WHERE schedule_id = ?',
      [id],
    );
    await db.update('schedules_next_date', {
      id: row!.id,
      base_next_date: date,
      local_next_date: date,
    });
  }

  it('pays a missed bill the bank already charged, and moves it on', async () => {
    const claude = await bill('Claude', -2160, '2026-11-24');
    await missBill(claude, 20261224);
    expect((await dueDate(claude))!.next_date).toBe(20261224);

    const result = await bankSync('lcl', [
      ['c', '2026-12-28', -22.15, 'CB CLAUDE.AI SUBSCRIPTION 27/12'],
    ]);
    expect(result.bills).toBe(1);
    expect(await byBankId('c')).toMatchObject({
      schedule: claude,
      payee_name: 'Claude',
    });
    expect((await dueDate(claude))!.next_date).toBe(20270124);
  });

  it('leaves a bill open when nothing fits', async () => {
    await bill('Claude', -2160, '2026-12-30');
    const result = await bankSync('lcl', [
      ['x', '2026-12-29', -45, 'CB SNCF 28/12'],
    ]);
    expect(result.bills).toBe(0);
    expect((await byBankId('x'))!.schedule).toBe(null);
  });

  it('lets the user say which payment paid a bill', async () => {
    const pass = await bill('Tisseo', -998, '2026-11-26');
    await missBill(pass, 20261226);
    await bankSync('lcl', [
      ['ride', '2026-12-28', -3, 'CB VELO TOULOUSE 26/12/26 CARD'],
      ['pass', '2026-12-28', -9.98, 'CB VELO TOULOUSE 26/12/26 CARD'],
      ['food', '2026-12-26', -45, 'CB AUCHAN 26/12/26 CARD'],
      ['in', '2026-12-26', 9.98, 'VIR FROM A FRIEND'],
    ]);
    const paidBy = await byBankId('pass');
    expect(paidBy!.schedule).toBe(null);

    const { payments } = await findBillPayments({ id: pass });
    expect(payments).toHaveLength(3);
    expect(payments[0]).toMatchObject({ id: paidBy!.id, account: 'LCL' });

    await linkBillPayments({
      id: pass,
      transactionIds: [paidBy!.id],
      isForOpenDate: true,
    });
    expect(await byBankId('pass')).toMatchObject({
      schedule: pass,
      payee: paidBy!.payee,
    });
    const due = (await dueDate(pass))!.next_date;
    expect(due).toBe(20270126);

    // An older payment of the same bill leaves its next date alone
    await linkBillPayments({
      id: pass,
      transactionIds: [(await byBankId('ride'))!.id],
    });
    expect((await dueDate(pass))!.next_date).toBe(due);
  });
});
