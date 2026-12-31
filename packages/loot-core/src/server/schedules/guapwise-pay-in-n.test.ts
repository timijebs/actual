import { reconcileTransactions } from '#server/accounts/sync';
// @ts-strict-ignore
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { runMutator } from '#server/mutators';
import { batchUpdateTransactions } from '#server/transactions';
import { loadRules, runRules } from '#server/transactions/transaction-rules';

import {
  addPaymentToPayInN,
  addPaymentToPayInNPlans,
  createPayInNPlan,
  findPayInNPayments,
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
    // The purchase as a debt (-120, outside the budget) and the first
    // payment arriving (+40).
    expect(inPayLater.map(t => t.amount)).toEqual([-12000, 4000]);
    expect(inPayLater[0].category).toBeNull();
    const account = await db.first<{ offbudget: number }>(
      'SELECT offbudget FROM accounts WHERE id = ?',
      [payLater.id],
    );
    expect(account.offbudget).toBe(1);

    // Only the payment comes out of the budget.
    const first = await db.getTransaction(synced);
    expect(first.account).toBe(bank);
    expect(first.transfer_id).toBeTruthy();
    expect(first.category).toBe(category);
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
    const { bank, planId } = await createFromSynced();
    const [payLater] = await getPayLaterAccounts();
    const toPayLater = await db.first<{ id: string }>(
      'SELECT id FROM payees WHERE transfer_acct = ?',
      [payLater.id],
    );

    // The bank names the charge its own way; it still links.
    const bankName = await db.insertPayee({ name: 'CB KLARNA 02/02/17' });
    const imported = await runRules({
      id: 'imported',
      account: bank,
      payee: bankName,
      amount: -4000,
      date: '2017-02-02',
    });
    expect(imported.schedule).toBe(planId);
    expect(imported.payee).toBe(toPayLater.id);
    expect(imported.category).toBeTruthy();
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

  it('adds a late charge to the plan by hand', async () => {
    const { bank, klarna, category, planId } = await createFromSynced();
    const late = await db.insertTransaction({
      account: bank,
      amount: -4000,
      payee: klarna,
      date: '2017-02-08',
    });
    await runMutator(() =>
      addPaymentToPayInN({ id: planId, transactionId: late }),
    );
    const linked = await db.getTransaction(late);
    expect(linked.schedule).toBe(planId);
    expect(linked.transfer_id).toBeTruthy();
    expect(linked.category).toBe(category);
    expect(linked.notes).toBe('Pay in 3 · Zalando · 2/3');
    const [plan] = await listPayInNPlans();
    expect(plan).toMatchObject({
      paidCount: 2,
      leftAmount: 4000,
      nextDate: '2017-03-01',
    });
  });

  it('adds an early payment of the whole rest and closes the plan', async () => {
    const { bank, klarna, planId } = await createFromSynced();
    const payoff = await db.insertTransaction({
      account: bank,
      amount: -8000,
      payee: klarna,
      date: '2017-01-10',
    });
    await runMutator(() =>
      addPaymentToPayInN({ id: planId, transactionId: payoff }),
    );
    expect((await db.getTransaction(payoff)).notes).toBe(
      'Pay in 3 · Zalando · paid off',
    );
    expect(await listPayInNPlans()).toEqual([]);
  });

  it('counts an early payment against the instalments it covers', async () => {
    const ids = await setup();
    const planId = await runMutator(() =>
      createPayInNPlan({
        transactionId: ids.synced,
        shop: 'Zalando',
        provider: 'Klarna',
        total: 16000,
        count: 4,
        every: 'month',
        category: ids.category,
      }),
    );
    const early = await db.insertTransaction({
      account: ids.bank,
      amount: -8000,
      payee: ids.klarna,
      date: '2017-01-10',
    });
    await runMutator(() =>
      addPaymentToPayInN({ id: planId, transactionId: early }),
    );
    expect((await db.getTransaction(early)).notes).toBe(
      'Pay in 4 · Zalando · 2-3/4',
    );
    const [plan] = await listPayInNPlans();
    expect(plan).toMatchObject({
      paidCount: 3,
      leftAmount: 4000,
      nextAmount: 4000,
      nextDate: '2017-04-01',
    });
  });

  it('merges the bank charge with an instalment paid early in the app', async () => {
    const { bank, planId } = await createFromSynced();
    await runMutator(() => payNextPayInN({ id: planId }));
    // Two days later the bank syncs the same charge under its own name.
    await runMutator(() =>
      reconcileTransactions(bank, [
        {
          date: '2017-01-03',
          amount: -4000,
          payee_name: 'CB KLARNA 03/01/17',
          imported_id: 'bank-1',
        },
      ]),
    );
    const rows = await db.all<{ amount: number; schedule: string }>(
      'SELECT amount, schedule FROM v_transactions WHERE account = ? AND tombstone = 0 ORDER BY date',
      [bank],
    );
    // No duplicate: still the first payment and the one paid early.
    expect(rows.map(r => r.amount)).toEqual([-4000, -4000]);
    expect(rows[1].schedule).toBe(planId);
    const [plan] = await listPayInNPlans();
    expect(plan).toMatchObject({ paidCount: 2, leftAmount: 4000 });
  });

  it('finds the later instalments already paid from the first one', async () => {
    const { bank, klarna, synced } = await setup();
    const other = await db.insertPayee({ name: 'CB KLARNA 31/01/17' });
    // The second instalment, paid a day early under the bank's own name.
    const second = await db.insertTransaction({
      account: bank,
      amount: -4000,
      payee: other,
      date: '2017-01-31',
    });
    // Noise: another amount, and a matching amount far from any due date.
    await db.insertTransaction({
      account: bank,
      amount: -2500,
      payee: klarna,
      date: '2017-02-01',
    });
    await db.insertTransaction({
      account: bank,
      amount: -4000,
      payee: klarna,
      date: '2017-01-15',
    });
    // In tests, today is 2017-01-01, so move the first payment back.
    await db.updateTransaction({ id: synced, date: '2016-12-31' });
    await db.updateTransaction({ id: second, date: '2017-01-30' });

    const found = await findPayInNPayments({
      transactionId: synced,
      count: 3,
      every: 'month',
      total: 12000,
    });
    // Nothing paid yet (30 Jan is in the future) and nothing due yet.
    expect(found?.instalments).toEqual([]);

    await db.updateTransaction({ id: synced, date: '2016-11-30' });
    await db.updateTransaction({ id: second, date: '2016-12-29' });
    const found2 = await findPayInNPayments({
      transactionId: synced,
      count: 3,
      every: 'month',
      total: 12000,
    });
    expect(found2?.instalments).toEqual([
      {
        n: 2,
        dueDate: '2016-12-30',
        expectedAmount: 4000,
        match: {
          id: second,
          date: '2016-12-29',
          amount: 4000,
          payee: other,
          payLaterAccount: null,
        },
      },
      // The third isn't due yet (30 Jan), so it isn't looked for.
    ]);

    // Paid three weeks early still counts.
    await db.updateTransaction({ id: second, date: '2016-12-08' });
    const found3 = await findPayInNPayments({
      transactionId: synced,
      count: 3,
      every: 'month',
      total: 12000,
    });
    expect(found3?.instalments[0].match?.id).toBe(second);

    // Picked from the middle, it finds the first payment too.
    const fromSecond = await findPayInNPayments({
      transactionId: second,
      count: 3,
      every: 'month',
      total: 12000,
    });
    expect(fromSecond?.first.id).toBe(synced);
    expect(fromSecond?.pickedN).toBe(2);
    expect(fromSecond?.instalments[0].match?.id).toBe(second);
  });

  it('leaves out ordinary payments of about the same amount', async () => {
    const { bank, klarna, synced } = await setup();
    await db.updateTransaction({ id: synced, date: '2016-11-20' });
    const market = await db.insertPayee({ name: 'Farmers market' });
    const other = await db.insertPayee({ name: 'PAYPAL *STREAMING' });
    for (const [payee, date] of [
      [market, '2016-12-04'],
      [other, '2016-12-05'],
      [market, '2016-12-18'],
    ]) {
      await db.insertTransaction({ account: bank, amount: -3990, payee, date });
    }
    const find = () =>
      findPayInNPayments({
        transactionId: synced,
        count: 4,
        every: '2-weeks',
        total: 16000,
      });
    const found = await find();
    expect(found?.pickedN).toBe(1);
    expect(found?.instalments.every(item => item.match == null)).toBe(true);

    // The provider's own charges still count.
    const second = await db.insertTransaction({
      account: bank,
      amount: -4000,
      payee: klarna,
      date: '2016-12-04',
    });
    expect((await find())?.instalments[0].match?.id).toBe(second);
  });

  it('takes an old plan with a bank charge first, then Pay later transfers', async () => {
    const { bank, klarna, category } = await setup();
    const tracking = await db.insertAccount({
      name: 'Pay Later',
      offbudget: 1,
    });
    const toTracking = await db.insertPayee({
      name: '',
      transfer_acct: tracking,
    });
    // The provider's first charge at the bank, and the debt left after it.
    const first = await db.insertTransaction({
      account: bank,
      amount: -2986,
      payee: klarna,
      category,
      date: '2016-11-16',
    });
    await db.insertTransaction({
      account: tracking,
      amount: -5972,
      payee: klarna,
      date: '2016-11-16',
    });
    const second = await runMutator(async () => {
      await batchUpdateTransactions({
        added: [
          {
            id: 'second',
            account: bank,
            amount: -2986,
            payee: toTracking,
            category,
            date: '2016-12-01',
          },
        ],
      });
      return 'second';
    });

    const found = await findPayInNPayments({
      transactionId: first,
      count: 3,
      every: 'month',
      total: 8958,
    });
    expect(found?.instalments[0].match).toMatchObject({
      id: second,
      payLaterAccount: tracking,
    });
    // The same plan, picked from its second payment.
    const back = await findPayInNPayments({
      transactionId: second,
      count: 3,
      every: 'month',
      total: 8958,
    });
    expect(back?.first.id).toBe(first);

    await runMutator(() =>
      createPayInNPlan({
        transactionIds: [first, second],
        shop: 'Amazon',
        provider: 'Klarna',
        total: 8958,
        count: 3,
        every: 'month',
        category: null,
      }),
    );
    // No second debt, and the bank charge stays as it was.
    const debts = await db.all<{ amount: number }>(
      'SELECT amount FROM v_transactions WHERE account = ? AND amount < 0',
      [tracking],
    );
    expect(debts.map(d => d.amount)).toEqual([-5972]);
    const charge = await db.getTransaction(first);
    expect(charge).toMatchObject({
      payee: klarna,
      category,
      notes: 'Pay in 3 · Amazon · 1/3',
    });
    const [plan] = await listPayInNPlans();
    expect(plan).toMatchObject({ paidCount: 2, leftAmount: 2986 });
    expect(plan.plan.payLaterAccount).toBe(tracking);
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
  it('uses an existing "Pay Later" tracking account', async () => {
    const tracking = await db.insertAccount({
      name: 'Pay Later',
      offbudget: 1,
    });
    await db.insertPayee({ name: '', transfer_acct: tracking });
    const { planId } = await createFromSynced();
    const [plan] = await listPayInNPlans();
    expect(plan.id).toBe(planId);
    expect(plan.plan.payLaterAccount).toBe(tracking);
    const type = await db.first<{ value: string }>(
      'SELECT value FROM preferences WHERE id = ?',
      [`guapwise-account-type-${tracking}`],
    );
    expect(type.value).toBe('pay-later');
  });

  it('converts an old plan tracked by hand without a second debt', async () => {
    const { bank, klarna, category } = await setup();
    const tracking = await db.insertAccount({
      name: 'Pay Later',
      offbudget: 1,
    });
    const toTracking = await db.insertPayee({
      name: '',
      transfer_acct: tracking,
    });
    // The debt as it was recorded by hand, then two payments to it.
    await db.insertTransaction({
      account: tracking,
      amount: -2829,
      payee: klarna,
      date: '2016-11-01',
    });
    const paymentIds = [];
    for (const date of ['2016-11-01', '2016-12-01']) {
      const id = await runMutator(async () => {
        const newId = `pay-${date}`;
        await batchUpdateTransactions({
          added: [
            {
              id: newId,
              account: bank,
              amount: -943,
              payee: toTracking,
              category,
              date,
            },
          ],
        });
        return newId;
      });
      paymentIds.push(id);
    }

    await runMutator(() =>
      createPayInNPlan({
        transactionIds: paymentIds,
        shop: 'Fnac',
        provider: 'Klarna',
        total: 2829,
        count: 3,
        every: 'month',
        category: null,
      }),
    );

    // Still one debt entry, and the balance is what's left: -9.43.
    const debts = await db.all<{ amount: number }>(
      'SELECT amount FROM v_transactions WHERE account = ? AND amount < 0',
      [tracking],
    );
    expect(debts.map(d => d.amount)).toEqual([-2829]);
    const payment = await db.getTransaction(paymentIds[1]);
    expect(payment.category).toBe(category);
    expect(payment.notes).toBe('Pay in 3 · Fnac · 2/3');
    const [plan] = await listPayInNPlans();
    expect(plan.plan.payLaterAccount).toBe(tracking);
    expect(plan).toMatchObject({ paidCount: 2, leftAmount: 943 });
  });

  it('starts from a plan already under way', async () => {
    const { bank, klarna, category } = await setup();
    const second = await db.insertTransaction({
      account: bank,
      amount: -943,
      payee: klarna,
      date: '2016-12-01',
    });
    const first = await db.insertTransaction({
      account: bank,
      amount: -943,
      payee: klarna,
      date: '2016-11-01',
    });
    const planId = await runMutator(() =>
      createPayInNPlan({
        // In any order: the oldest payment is the first instalment.
        transactionIds: [second, first],
        shop: 'Fnac',
        provider: 'Klarna',
        total: 2829,
        count: 3,
        every: 'month',
        category,
      }),
    );

    const [payLater] = await getPayLaterAccounts();
    const purchase = await db.first<{ amount: number; date: number }>(
      'SELECT amount, date FROM v_transactions WHERE account = ? AND amount < 0',
      [payLater.id],
    );
    expect(purchase).toEqual({ amount: -2829, date: 20161101 });
    expect((await db.getTransaction(first)).notes).toBe(
      'Pay in 3 · Fnac · 1/3',
    );
    const secondNow = await db.getTransaction(second);
    expect(secondNow.notes).toBe('Pay in 3 · Fnac · 2/3');
    expect(secondNow.transfer_id).toBeTruthy();
    expect(secondNow.category).toBe(category);

    const [plan] = await listPayInNPlans();
    expect(plan).toMatchObject({
      id: planId,
      paidCount: 2,
      paidAmount: 1886,
      leftAmount: 943,
      nextDate: '2017-01-01',
      nextAmount: 943,
    });

    await runMutator(() => payNextPayInN({ id: planId }));
    expect(await listPayInNPlans()).toEqual([]);
  });

  it('opens a paid-off plan again when its payment is deleted', async () => {
    const { bank, planId } = await createFromSynced();
    await runMutator(() => payOffPayInN({ id: planId }));
    expect(await listPayInNPlans()).toEqual([]);

    const payOff = await db.first<{ id: string }>(
      `SELECT id FROM v_transactions WHERE account = ? AND notes LIKE '%paid off'`,
      [bank],
    );
    await runMutator(() =>
      batchUpdateTransactions({ deleted: [{ id: payOff.id }] }),
    );

    const [plan] = await listPayInNPlans();
    expect(plan).toMatchObject({
      id: planId,
      paidCount: 1,
      leftAmount: 8000,
      nextDate: '2017-02-01',
    });
    // The schedule follows, so the next instalment shows as due again.
    const schedule = await db.first<{ completed: number }>(
      'SELECT completed FROM schedules WHERE id = ?',
      [planId],
    );
    expect(schedule.completed).toBe(0);
  });

  it('splits one payment across two plans', async () => {
    const { bank, klarna, category, planId } = await createFromSynced();
    const other = await db.insertTransaction({
      account: bank,
      amount: -3000,
      payee: klarna,
      date: '2017-01-01',
    });
    const secondId = await runMutator(() =>
      createPayInNPlan({
        transactionId: other,
        shop: 'Amazon',
        provider: 'Klarna',
        total: 9000,
        count: 3,
        every: 'month',
        category,
      }),
    );
    await loadRules();
    // One charge for the rest of both: 80 + 60
    const both = await db.insertTransaction({
      account: bank,
      amount: -14000,
      payee: klarna,
      date: '2017-01-10',
    });
    await runMutator(() =>
      addPaymentToPayInNPlans({ ids: [planId, secondId], transactionId: both }),
    );

    expect(await listPayInNPlans()).toEqual([]);
    const parts = await db.all<{ amount: number; schedule: string }>(
      'SELECT amount, schedule FROM v_transactions WHERE parent_id = ? ORDER BY amount',
      [both],
    );
    expect(parts.map(p => p.amount)).toEqual([-8000, -6000]);
    expect(new Set(parts.map(p => p.schedule))).toEqual(
      new Set([planId, secondId]),
    );
  });
  it('gives each plan its next instalment from one payment', async () => {
    const { bank, klarna, category, planId } = await createFromSynced();
    const other = await db.insertTransaction({
      account: bank,
      amount: -3000,
      payee: klarna,
      date: '2017-01-01',
    });
    const secondId = await runMutator(() =>
      createPayInNPlan({
        transactionId: other,
        shop: 'Amazon',
        provider: 'Klarna',
        total: 9000,
        count: 3,
        every: 'month',
        category,
      }),
    );
    await loadRules();
    // One charge for the next instalment of each: 40 + 30
    const both = await db.insertTransaction({
      account: bank,
      amount: -7000,
      payee: klarna,
      date: '2017-01-10',
    });
    await runMutator(() =>
      addPaymentToPayInNPlans({ ids: [planId, secondId], transactionId: both }),
    );

    const plans = await listPayInNPlans();
    expect(
      plans.map(p => [p.paidCount, p.leftAmount]).sort((a, b) => a[1] - b[1]),
    ).toEqual([
      [2, 3000],
      [2, 4000],
    ]);
  });
});
