import { tmpdir } from 'node:os';

import MockDate from 'mockdate';

import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { runMutator } from '#server/mutators';
import { createSchedule as createScheduleBase } from '#server/schedules/app';
import * as sheet from '#server/sheet';
import { loadRules } from '#server/transactions/transaction-rules';
import type { RuleConditionEntity } from '#types/models';

import { generateForecast } from './app';
import {
  addInflow,
  getForecastStatus,
  isForecastActive,
  startForecast,
  stopForecast,
} from './guapwise-forecast';
import { getIncomeSuggestions, getOutlook } from './guapwise-outlook';

const createSchedule = createScheduleBase as (args: {
  conditions: RuleConditionEntity[];
}) => Promise<string>;

let bank = '';
let pay = '';
let rent = '';

async function setup() {
  await sheet.loadSpreadsheet(db);
  await runMutator(async () => {
    const incomeGroup = await db.insertCategoryGroup({
      name: 'Income',
      is_income: 1,
    });
    const starting = await db.insertCategory({
      name: 'Starting Balances',
      cat_group: incomeGroup,
      is_income: 1,
    });
    const salary = await db.insertCategory({
      name: 'Salary',
      cat_group: incomeGroup,
      is_income: 1,
    });
    bank = await db.insertAccount({ name: 'LCL', offbudget: 0 });
    await db.insertAccount({ name: 'Mortgage', offbudget: 1 });
    const employer = await db.insertPayee({ name: 'Adecco' });
    await db.insertTransaction({
      account: bank,
      amount: 100000,
      payee: employer,
      category: starting,
      date: '2026-08-01',
    });
    // Pay of 3000, 3200 and 3100 in the last three full months
    for (const [date, amount] of [
      ['2026-09-27', 300000],
      ['2026-10-27', 320000],
      ['2026-11-27', 310000],
    ] as const) {
      await db.insertTransaction({
        account: bank,
        amount,
        payee: employer,
        category: salary,
        date,
      });
    }
  });
  await loadMappings();
  await loadRules();

  pay = await createSchedule({
    conditions: [
      { op: 'is', field: 'account', value: bank },
      { op: 'is', field: 'amount', value: 310000 },
      {
        op: 'is',
        field: 'date',
        value: { start: '2026-12-27', frequency: 'monthly' },
      },
    ] satisfies RuleConditionEntity[],
  });
  rent = await createSchedule({
    conditions: [
      { op: 'is', field: 'account', value: bank },
      { op: 'is', field: 'amount', value: -150000 },
      {
        op: 'is',
        field: 'date',
        value: { start: '2026-12-31', frequency: 'monthly' },
      },
    ] satisfies RuleConditionEntity[],
  });
}

beforeAll(() => {
  process.env.ACTUAL_DATA_DIR ??= tmpdir();
});

beforeEach(async () => {
  await global.emptyDatabase()();
  await loadMappings();
  await loadRules();
  MockDate.set('2026-12-08T12:00:00');
  await setup();
});
afterEach(async () => {
  MockDate.reset();
  if (isForecastActive()) {
    await stopForecast();
  }
});

describe('outlook', () => {
  it('follows each on-budget account through scheduled money', async () => {
    const outlook = await getOutlook({ months: 3 }, generateForecast);
    expect(outlook.accounts.map(account => account.name)).toEqual(['LCL']);
    const lcl = outlook.accounts[0];
    // 1,000 + 3,000 + 3,200 + 3,100 on the books, pay on the 27th, rent on the 31st
    expect(lcl.balance).toBe(1000_00 + 9300_00);
    expect(outlook.rows[0].date).toBe('2026-12-08');
    expect(outlook.rows.some(row => row.date === '2026-12-27')).toBe(true);
    expect(
      outlook.rows.find(row => row.date === '2026-12-31')?.moves[0].amount,
    ).toBe(-150000);
  });

  it('names the lowest point and when an account goes below zero', async () => {
    await createSchedule({
      conditions: [
        { op: 'is', field: 'account', value: bank },
        { op: 'is', field: 'amount', value: -1200000 },
        { op: 'is', field: 'date', value: '2026-12-20' },
      ] satisfies RuleConditionEntity[],
    });
    const outlook = await getOutlook({ months: 3 }, generateForecast);
    const lcl = outlook.accounts[0];
    expect(lcl.lowest).toEqual({ date: '2026-12-20', balance: -170000 });
    expect(lcl.firstBelowZero).toBe('2026-12-20');
  });

  it('adds expected money on its date, once, in a forecast', async () => {
    await startForecast();
    await runMutator(() =>
      addInflow({ amount: 50000, date: '2026-12-15', label: 'Bonus' }),
    );
    const outlook = await getOutlook({ months: 1 }, generateForecast);
    const names = outlook.accounts.map(account => account.name);
    expect(names).toContain('Expected money');
    const expected = outlook.accounts.find(
      account => account.name === 'Expected money',
    )!;
    expect(expected.balance).toBe(0);
    expect(expected.lowest.balance).toBe(0);
    const last = outlook.rows[outlook.rows.length - 1];
    expect(last.balances[expected.id]).toBe(50000);
    await stopForecast();
  });

  it('does not count a scheduled inflow twice once it is expected money', async () => {
    await startForecast();
    const before = await getOutlook({ months: 1 }, generateForecast);
    await runMutator(() =>
      addInflow({
        amount: 310000,
        date: '2026-12-27',
        label: 'Adecco pay',
        scheduleId: pay,
      }),
    );
    const after = await getOutlook({ months: 1 }, generateForecast);
    const total = (outlook: typeof before) =>
      Object.values(outlook.rows[outlook.rows.length - 1].balances).reduce(
        (sum, balance) => sum + balance,
        0,
      );
    // The pay is in the outlook once, in Expected money instead of LCL
    expect(total(after)).toBe(total(before));
    const status = await getForecastStatus();
    expect(status.inflows[0].scheduleId).toBe(pay);
    await stopForecast();
  });
});

describe('days in the outlook', () => {
  const scheduleOn = (date: string, amount: number) =>
    createSchedule({
      conditions: [
        { op: 'is', field: 'account', value: bank },
        { op: 'is', field: 'amount', value: amount },
        { op: 'is', field: 'date', value: date },
      ] satisfies RuleConditionEntity[],
    });

  it('keeps a day whose bill and money coming in cancel out', async () => {
    const bill = await scheduleOn('2026-12-15', -5000);
    const back = await scheduleOn('2026-12-15', 5000);
    const outlook = await getOutlook({ months: 1 }, generateForecast);
    const day = outlook.rows.find(row => row.date === '2026-12-15');
    expect(day?.moves.map(move => move.scheduleId).sort()).toEqual(
      [bill, back].sort(),
    );
  });

  it('leaves out pay that is counted as expected money, not its day', async () => {
    const bill = await scheduleOn('2026-12-27', -5000);
    await startForecast();
    await runMutator(() =>
      addInflow({
        amount: 310000,
        date: '2026-12-27',
        label: 'Adecco pay',
        scheduleId: pay,
      }),
    );
    const outlook = await getOutlook({ months: 1 }, generateForecast);
    const day = outlook.rows.find(row => row.date === '2026-12-27');
    expect(day?.moves.map(move => move.scheduleId)).toEqual([bill, undefined]);
    expect(day?.moves.map(move => move.amount)).toEqual([-5000, 310000]);
    await stopForecast();
  });
});

describe('income suggestions', () => {
  it('offers the next scheduled inflow and a typical income', async () => {
    const ideas = await getIncomeSuggestions(generateForecast);
    expect(ideas.scheduled).toHaveLength(1);
    expect(ideas.scheduled[0]).toMatchObject({
      scheduleId: pay,
      amount: 310000,
      date: '2026-12-27',
      accountName: 'LCL',
    });
    // Starting Balances is not income; Sep, Oct, Nov averaged
    expect(ideas.typical).toEqual({ amount: 310000, months: 3 });
    expect(rent).not.toBe(pay);
  });

  it('offers the next pay once the first is added as expected money', async () => {
    await startForecast();
    await runMutator(() =>
      addInflow({
        amount: 310000,
        date: '2026-12-27',
        label: 'Adecco pay',
        scheduleId: pay,
      }),
    );
    const ideas = await getIncomeSuggestions(generateForecast);
    expect(ideas.scheduled).toHaveLength(1);
    expect(ideas.scheduled[0].date).toBe('2027-01-27');
    await stopForecast();
  });

  it('averages only the months the budget has history for', async () => {
    db.runQuery(`UPDATE transactions SET tombstone = 1 WHERE date < 20261101`);
    const ideas = await getIncomeSuggestions(generateForecast);
    expect(ideas.typical?.months).toBe(1);
    expect(ideas.typical?.amount).toBe(310000);
  });
});
