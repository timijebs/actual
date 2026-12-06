// @ts-strict-ignore
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { runMutator } from '#server/mutators';
import { loadRules, runRules } from '#server/transactions/transaction-rules';

import {
  createPayInNPlan,
  getPayLaterAccounts,
  listPayInNPlans,
  payNextPayInN,
  payOffPayInN,
} from './guapwise-pay-in-n';

beforeEach(async () => {
  await global.emptyDatabase()();
  await loadMappings();
  await loadRules();
});

// In tests `currentDay()` is 2017-01-01.
async function setup() {
  const bank = await db.insertAccount({ name: 'Revolut' });
  await db.insertPayee({ name: '', transfer_acct: bank });
  const klarna = await db.insertPayee({ name: 'Klarna' });
  const category = await db.insertCategory({
    name: 'Clothing',
    cat_group: await db.insertCategoryGroup({ name: 'Wants' }),
  });
  const synced = await db.insertTransaction({
    account: bank,
    amount: -4000,
    payee: klarna,
    date: '2017-01-01',
  });
  return { bank, klarna, category, synced };
}

async function createFromSynced() {
  const ids = await setup();
  const planId = await runMutator(() =>
    createPayInNPlan({
      transactionId: ids.synced,
      shop: 'Zalando',
      provider: 'Klarna',
      total: 12000,
      count: 3,
      every: 'month',
      category: ids.category,
    }),
  );
  await loadRules();
  return { ...ids, planId };
}

describe('Pay in N', () => {
  it('records the purchase and turns the synced payment into a transfer', async () => {
    const { bank, synced, category, planId } = await createFromSynced();

    const [payLater] = await getPayLaterAccounts();
    expect(payLater.name).toBe('Pay later');

    const inPayLater = await db.all<{ amount: number; category: string }>(
      'SELECT amount, category FROM v_transactions WHERE account = ? ORDER BY amount',
      [payLater.id],
    );
    // The purchase (-120) and the first payment arriving (+40).
    expect(inPayLater.map(t => t.amount)).toEqual([-12000, 4000]);
    expect(inPayLater[0].category).toBe(category);

    const first = await db.getTransaction(synced);
    expect(first.account).toBe(bank);
    expect(first.transfer_id).toBeTruthy();
    expect(first.category).toBeNull();
    expect(first.notes).toBe('Pay in 3 · Zalando · 1/3');

    const [plan] = await listPayInNPlans();
    expect(plan.id).toBe(planId);
    expect(plan).toMatchObject({
      paidCount: 1,
      paidAmount: 4000,
      leftAmount: 8000,
      nextDate: '2017-02-01',
      nextAmount: 4000,
    });
  });

  it('links the provider charge from the bank and makes it a transfer', async () => {
    const { bank, klarna, planId } = await createFromSynced();
    const [payLater] = await getPayLaterAccounts();
    const toPayLater = await db.first<{ id: string }>(
      'SELECT id FROM payees WHERE transfer_acct = ?',
      [payLater.id],
    );

    const imported = await runRules({
      id: 'imported',
      account: bank,
      payee: klarna,
      amount: -4000,
      date: '2017-02-02',
    });
    expect(imported.schedule).toBe(planId);
    expect(imported.payee).toBe(toPayLater.id);
  });

  it('pays the next instalment early, then the rest', async () => {
    const { bank, planId } = await createFromSynced();

    await runMutator(() => payNextPayInN({ id: planId }));
    const [plan] = await listPayInNPlans();
    expect(plan).toMatchObject({
      paidCount: 2,
      leftAmount: 4000,
      nextDate: '2017-03-01',
    });

    await runMutator(() => payOffPayInN({ id: planId }));
    expect(await listPayInNPlans()).toEqual([]);

    const payments = await db.all<{ amount: number }>(
      'SELECT amount FROM v_transactions WHERE account = ? ORDER BY date, amount',
      [bank],
    );
    expect(payments.map(p => p.amount)).toEqual([-4000, -4000, -4000]);
  });

  it('creates a plan without a synced payment', async () => {
    const { bank } = await setup();
    await runMutator(() =>
      createPayInNPlan({
        bankAccount: bank,
        date: '2017-01-01',
        shop: 'Fnac',
        provider: 'PayPal',
        total: 10000,
        count: 4,
        every: '2-weeks',
        category: null,
      }),
    );
    const [plan] = await listPayInNPlans();
    expect(plan.plan.amounts).toEqual([2500, 2500, 2500, 2500]);
    expect(plan).toMatchObject({ paidCount: 1, nextDate: '2017-01-15' });
  });
});
