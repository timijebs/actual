// GuapWise: scheduled bills, Pay in N and forecasts around month ends, the
// new year, and changes made afterwards. In tests today is 2017-01-01.
import { tmpdir } from 'node:os';

import MockDate from 'mockdate';

import { loadContext } from '#server/ai/guapwise-ai-data';
import { listBills } from '#server/ai/guapwise-ai-look';
import { runAiTool } from '#server/ai/guapwise-ai-tools';
import { setBudget } from '#server/budget/actions';
import { getCategoryNeeds } from '#server/budget/guapwise-auto-assign';
import { getScheduledBills } from '#server/budget/guapwise-scheduled-bills';
import * as db from '#server/db';
import { app as forecastApp, generateForecast } from '#server/forecast/app';
import {
  addInflow,
  getForecastStatus,
  isForecastActive,
  startForecast,
  stopForecast,
} from '#server/forecast/guapwise-forecast';
import {
  getIncomeSuggestions,
  getOutlook,
} from '#server/forecast/guapwise-outlook';
import { runMutator } from '#server/mutators';
import {
  advanceSchedulesService,
  createSchedule,
  postTransactionForSchedule,
  skipNextDate,
} from '#server/schedules/app';
import {
  createPayInNPlan,
  getPayInNMonth,
  listPayInNPlans,
  payNextPayInN,
} from '#server/schedules/guapwise-pay-in-n';
import * as sheet from '#server/sheet';
import {
  closeTestBudget,
  LAST_MONTH,
  openTestBudget,
  THIS_MONTH,
} from '#server/tests/guapwise-budget';
import { batchUpdateTransactions } from '#server/transactions';
import { app as transactionsApp } from '#server/transactions/app';
import { loadRules, runRules } from '#server/transactions/transaction-rules';
import { undo } from '#server/undo';
import type { AiAccess } from '#shared/guapwise-ai';
import type { RecurConfig } from '#types/models/schedule';

const ACCESS: AiAccess = {
  permission: 'change',
  hiddenAccounts: [],
  rules: '',
};

beforeAll(() => {
  process.env.ACTUAL_DATA_DIR ??= tmpdir();
});
beforeEach(async () => {
  // The outlook reads the clock itself
  MockDate.set('2017-01-01T12:00:00');
  await openTestBudget();
});
afterEach(async () => {
  if (isForecastActive()) {
    await stopForecast();
  }
  MockDate.reset();
  await closeTestBudget();
});

function monthly(start: string): RecurConfig {
  return { start, frequency: 'monthly', interval: 1, patterns: [] };
}

/** A scheduled payment from the bank, in a category. */
async function schedule(
  name: string,
  category: string,
  amount: number,
  date: RecurConfig,
  fields: { posts_transaction?: boolean } = {},
) {
  const id = await runMutator(async () => {
    const payee = await db.insertPayee({ name });
    const scheduleId = await createSchedule({
      schedule: { name, ...fields },
      conditions: [
        { op: 'is', field: 'payee', value: payee },
        { op: 'is', field: 'account', value: 'bank' },
        { op: 'is', field: 'amount', value: amount },
        { op: 'isapprox', field: 'date', value: date },
      ],
    });
    const row = await db.first<{ rule: string }>(
      'SELECT rule FROM schedules WHERE id = ?',
      [scheduleId],
    );
    await db.update('rules', {
      id: row?.rule,
      actions: JSON.stringify([
        { op: 'link-schedule', value: scheduleId },
        { op: 'set', field: 'category', value: category },
      ]),
    });
    return scheduleId;
  });
  await loadRules();
  return id;
}

async function setNextDate(id: string, date: string) {
  await runMutator(async () => {
    const row = await db.first<{ id: string }>(
      'SELECT id FROM schedules_next_date WHERE schedule_id = ?',
      [id],
    );
    await db.update('schedules_next_date', {
      id: row?.id,
      local_next_date: db.toDateRepr(date),
      base_next_date: db.toDateRepr(date),
    });
  });
}

async function outlookMoves(months = 2) {
  const outlook = await getOutlook({ months }, generateForecast);
  return outlook.rows.flatMap(row =>
    row.moves.map(move => [row.date, move.amount]),
  );
}

async function needOf(category: string, month = THIS_MONTH) {
  await sheet.waitOnSpreadsheet();
  return (await getCategoryNeeds(month)).get(category)?.need ?? 0;
}

describe('a bill that is paid', () => {
  it('is not asked for again on the day it is paid', async () => {
    const rent = await schedule('Rent', 'rent', -7500, monthly('2017-01-01'));
    await runMutator(() =>
      setBudget({ category: 'rent', month: THIS_MONTH, amount: 7500 }),
    );
    expect(await needOf('rent')).toBe(0);
    await runMutator(() => postTransactionForSchedule({ id: rent }));
    await runMutator(() => advanceSchedulesService(true));
    expect(await needOf('rent')).toBe(0);
    // It is still one of the month's costs
    expect((await getScheduledBills(THIS_MONTH)).get('rent')).toEqual({
      upcoming: 0,
      month: -7500,
    });
  });

  it('is not asked for again when paid two days early', async () => {
    const rent = await schedule('Rent', 'rent', -7500, monthly('2017-01-03'));
    await runMutator(async () => {
      await setBudget({ category: 'rent', month: THIS_MONTH, amount: 7500 });
      await db.insertTransaction({
        account: 'bank',
        category: 'rent',
        amount: -7500,
        date: '2017-01-01',
        schedule: rent,
      });
    });
    await runMutator(() => advanceSchedulesService(true));
    expect(await needOf('rent')).toBe(0);
    // A connected AI hears of the next one, not of this one
    const list = await listBills(await loadContext(ACCESS), { days: 45 });
    expect(list.scheduled.map(bill => bill.date)).toEqual(['2017-02-03']);
  });
});

describe('a bill that is late', () => {
  it('counts today in the outlook, once', async () => {
    const rent = await schedule('Rent', 'rent', -7500, monthly('2016-12-31'));
    await setNextDate(rent, '2016-12-31');
    expect(await outlookMoves()).toEqual([
      ['2017-01-01', -7500],
      ['2017-01-31', -7500],
      ['2017-02-28', -7500],
    ]);
  });

  it('no longer counts once it is paid after its date', async () => {
    const rent = await schedule('Rent', 'rent', -7500, monthly('2016-12-30'));
    await setNextDate(rent, '2016-12-30');
    await runMutator(() =>
      db.insertTransaction({
        account: 'bank',
        category: 'rent',
        amount: -7500,
        date: '2016-12-31',
        schedule: rent,
      }),
    );
    expect(await outlookMoves()).toEqual([
      ['2017-01-30', -7500],
      ['2017-02-28', -7500],
    ]);
  });
});

describe('forecasts', () => {
  it('keep pretend spending that is split over categories', async () => {
    await startForecast();
    await runMutator(() =>
      batchUpdateTransactions({
        added: [
          {
            id: 'parent',
            account: 'bank',
            date: '2017-01-05',
            amount: -3000,
            payee: 'shop',
            is_parent: true,
          },
          {
            id: 'part-1',
            account: 'bank',
            date: '2017-01-05',
            amount: -1000,
            category: 'food',
            notes: 'bread',
            is_child: true,
            parent_id: 'parent',
          },
          {
            id: 'part-2',
            account: 'bank',
            date: '2017-01-05',
            amount: -2000,
            payee: 'to-savings',
            is_child: true,
            parent_id: 'parent',
          },
        ],
      }),
    );
    const read = () =>
      db.all(
        `SELECT t.account, t.amount, t.category, t.notes, t.is_parent, t.is_child
         FROM v_transactions_internal_alive t
         WHERE t.id != 'first-pay' ORDER BY t.account, t.amount`,
      );
    const before = await read();
    // The split, its two parts, and the savings side of the transfer
    expect(before).toHaveLength(4);
    const { savedId } = await stopForecast({ save: { name: 'Sofa' } });
    await startForecast({ savedId });
    expect(await read()).toEqual(before);
  });

  it('count scheduled pay again when adding it is undone', async () => {
    const pay = await schedule('Pay', 'income', 50000, monthly('2017-01-10'));
    await startForecast();
    await forecastApp.handlers['guapwise/forecast-add-inflow']({
      amount: 50000,
      date: '2017-01-10',
      label: 'Pay',
      scheduleId: pay,
    });
    const once = [
      ['2017-01-10', 50000],
      ['2017-02-10', 50000],
    ];
    expect(await outlookMoves()).toEqual(once);
    await undo();
    expect((await getForecastStatus()).inflows).toEqual([]);
    expect(await outlookMoves()).toEqual(once);
    const { scheduled } = await getIncomeSuggestions(generateForecast);
    expect(scheduled.map(idea => idea.date)).toEqual(['2017-01-10']);
  });

  it("leave next month's pay in once this month's has come", async () => {
    const pay = await schedule('Pay', 'income', 50000, monthly('2017-01-01'));
    await startForecast();
    await runMutator(() =>
      addInflow({
        amount: 50000,
        date: '2017-01-01',
        label: 'Pay',
        scheduleId: pay,
      }),
    );
    const { savedId } = await stopForecast({ save: { name: 'January' } });
    await runMutator(() => skipNextDate({ id: pay }));
    MockDate.set('2017-01-05T12:00:00');
    await startForecast({ savedId });
    expect(await outlookMoves()).toEqual([
      ['2017-02-01', 50000],
      ['2017-03-01', 50000],
    ]);
  });

  it('take one real payment as the arrival of one amount only', async () => {
    await startForecast();
    await runMutator(async () => {
      await addInflow({ amount: 50000, date: '2017-01-01', label: 'A' });
      await addInflow({ amount: 50000, date: '2017-01-02', label: 'B' });
    });
    const { savedId } = await stopForecast({ save: { name: 'Two' } });
    await runMutator(() =>
      db.insertTransaction({
        account: 'bank',
        category: 'income',
        amount: 50000,
        date: '2017-01-02',
      }),
    );
    await startForecast({ savedId });
    const { inflows } = await getForecastStatus();
    expect(
      inflows.map(inflow => [inflow.label, inflow.arrived?.date ?? null]),
    ).toEqual([
      ['A', null],
      ['B', '2017-01-02'],
    ]);
  });
});

describe('Pay in N', () => {
  it.each(['2016-12-31', '2017-01-31', '2017-01-30'])(
    'bought on %s keeps its day after a short month',
    async date => {
      const id = await runMutator(() =>
        createPayInNPlan({
          bankAccount: 'bank',
          date,
          shop: 'Sofa',
          provider: 'Klarna',
          total: 16000,
          count: 4,
          every: 'month',
          category: 'fun',
        }),
      );
      await loadRules();
      const [{ plan }] = await listPayInNPlans();
      const later = plan.dates.slice(1);
      const due = async () =>
        (await outlookMoves(5))
          .filter(([day, amount]) => amount === -4000 && day !== date)
          .map(([day]) => day);
      expect(await due()).toEqual(later);
      // The provider's charge on each of those days belongs to the plan
      for (const day of later) {
        const charge = await runRules({
          id: 'charge',
          account: 'bank',
          amount: -4000,
          date: day,
        });
        expect([day, charge.schedule]).toEqual([day, id]);
      }
      await runMutator(() => payNextPayInN({ id }));
      await listPayInNPlans();
      await runMutator(() => payNextPayInN({ id }));
      await listPayInNPlans();
      expect(await due()).toEqual(later.slice(2));
    },
  );

  it("keeps its first payment when that is merged with the bank's", async () => {
    await runMutator(() =>
      createPayInNPlan({
        bankAccount: 'bank',
        date: '2017-01-01',
        shop: 'Sofa',
        provider: 'Klarna',
        total: 12000,
        count: 3,
        every: 'month',
        category: 'fun',
      }),
    );
    await loadRules();
    const cost = async () =>
      (await getPayInNMonth({ month: THIS_MONTH })).byCategory.fun?.month;
    expect(await cost()).toBe(4000);
    const [{ plan }] = await listPayInNPlans();
    await runMutator(() =>
      db.insertTransaction({
        id: 'from-bank',
        account: 'bank',
        amount: -4000,
        date: '2017-01-01',
        imported_id: 'b1',
        imported_payee: 'KLARNA',
      }),
    );
    const kept = await transactionsApp.handlers['transactions-merge']([
      { id: plan.firstPaymentId },
      { id: 'from-bank' },
    ]);
    expect(kept).toBe('from-bank');
    expect(await cost()).toBe(4000);
    await undo();
    expect(await cost()).toBe(4000);
  });
});

describe('an account in another currency', () => {
  beforeEach(() =>
    runMutator(async () => {
      const pounds = { code: 'GBP', rate: null };
      const rates = {
        base: 'EUR',
        fetched: '2017-01-01',
        rates: { '2016-12-30': 0.8 },
      };
      for (const [id, value] of [
        ['defaultCurrencyCode', 'EUR'],
        ['guapwise-account-currency-loan', JSON.stringify(pounds)],
        ['guapwise-fx-GBP', JSON.stringify(rates)],
      ]) {
        await db.update('preferences', { id, value });
      }
    }),
  );

  const amounts = async () =>
    Object.fromEntries(
      (
        await db.all<{ account: string; amount: number }>(
          "SELECT account, amount FROM v_transactions WHERE id != 'first-pay'",
        )
      ).map(row => [row.account, row.amount]),
    );

  it('gets its own amount when a transfer is sent there instead', async () => {
    const update = transactionsApp.handlers['transactions-batch-update'];
    await update({
      added: [
        {
          id: 'move',
          account: 'bank',
          amount: -10000,
          date: '2017-01-01',
          payee: 'to-savings',
        },
      ],
    });
    expect(await amounts()).toEqual({ bank: -10000, savings: 10000 });
    await update({ updated: [{ id: 'move', payee: 'to-loan' }] });
    expect(await amounts()).toEqual({ bank: -10000, loan: 8000 });
    await update({ updated: [{ id: 'move', payee: 'to-savings' }] });
    expect(await amounts()).toEqual({ bank: -10000, savings: 10000 });
  });

  it('counts in euros in the outlook when it pays into the bank', async () => {
    await runMutator(() =>
      createSchedule({
        conditions: [
          { op: 'is', field: 'payee', value: 'to-bank' },
          { op: 'is', field: 'account', value: 'loan' },
          { op: 'is', field: 'amount', value: -8000 },
          { op: 'is', field: 'date', value: '2017-01-10' },
        ],
      }),
    );
    expect(await outlookMoves()).toEqual([['2017-01-10', 10000]]);
  });
});

describe('what a connected AI changes', () => {
  it('pays the scheduled bill it adds, so it is not posted twice', async () => {
    await schedule('Landlord', 'rent', -7500, monthly('2017-01-01'), {
      posts_transaction: true,
    });
    await runAiTool(
      'add_transactions',
      {
        transactions: [
          {
            account: 'bank',
            date: '2017-01-01',
            amount: -75,
            payee: 'Landlord',
            category: 'rent',
          },
        ],
      },
      ACCESS,
    );
    await runMutator(() => advanceSchedulesService(true));
    expect(
      await db.all('SELECT id FROM v_transactions WHERE amount = -7500'),
    ).toHaveLength(1);
  });

  it('starts a new target this month, not in the months before', async () => {
    await runAiTool(
      'set_target',
      { category: 'food', amount: 50, frequency: 'monthly' },
      ACCESS,
    );
    expect(await needOf('food')).toBe(5000);
    expect(await needOf('food', LAST_MONTH)).toBe(0);
  });
});
