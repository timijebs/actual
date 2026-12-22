import { tmpdir } from 'node:os';

import * as sqlite from '#platform/server/sqlite';
import { setBudget } from '#server/budget/actions';
import * as budget from '#server/budget/base';
import { applyAutoAssign } from '#server/budget/guapwise-auto-assign';
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { runMutator } from '#server/mutators';
import * as sheet from '#server/sheet';
import { batchUpdateTransactions } from '#server/transactions';
import { loadRules } from '#server/transactions/transaction-rules';
import { serializeTargets } from '#shared/guapwise-targets';
import * as monthUtils from '#shared/months';

import {
  addInflow,
  getForecastStatus,
  isForecastActive,
  listSavedForecasts,
  startForecast,
  stopForecast,
  updateInflow,
  updateSavedForecast,
} from './guapwise-forecast';

const month = monthUtils.currentMonth();
const nextMonth = monthUtils.addMonths(month, 1);

async function setup() {
  await sheet.loadSpreadsheet(db);
  let ids = { bank: '', groceries: '' };
  await runMutator(async () => {
    const incomeGroup = await db.insertCategoryGroup({
      name: 'Income',
      is_income: 1,
    });
    const income = await db.insertCategory({
      name: 'Inflow',
      cat_group: incomeGroup,
      is_income: 1,
    });
    const group = await db.insertCategoryGroup({ name: 'Needs' });
    const groceries = await db.insertCategory({
      name: 'Groceries',
      cat_group: group,
    });
    const bank = await db.insertAccount({ name: 'LCL', offbudget: 0 });
    const employer = await db.insertPayee({ name: 'Adecco' });
    await db.insertTransaction({
      account: bank,
      amount: 100000,
      payee: employer,
      category: income,
      date: month + '-02',
    });
    ids = { bank, groceries };
  });
  await budget.createAllBudgets();
  await runMutator(() =>
    setBudget({ category: ids.groceries, month, amount: 30000 }),
  );
  await sheet.waitOnSpreadsheet();
  return ids;
}

function cell(forMonth: string, name: string) {
  return sheet.getCellValue(monthUtils.sheetForMonth(forMonth), name);
}

async function snapshot() {
  return Buffer.from(await sqlite.exportDatabase(db.getDatabase()!)).toString(
    'base64',
  );
}

beforeAll(() => {
  // Desktop's sqlite exports a database through a file
  process.env.ACTUAL_DATA_DIR ??= tmpdir();
});

beforeEach(async () => {
  await global.emptyDatabase()();
  await loadMappings();
  await loadRules();
});

afterEach(async () => {
  if (isForecastActive()) {
    await stopForecast();
  }
});

function targetPrefFor(categoryId: string, amount: number) {
  return {
    id: 'guapwise-target-' + categoryId,
    value: serializeTargets([
      { cadence: 'monthly', amount, mode: 'set-aside' },
    ]),
  };
}

async function realPref(id: string) {
  const row = await db.first<{ value: string }>(
    'SELECT value FROM preferences WHERE id = ?',
    [id],
  );
  return row?.value ?? null;
}

describe('GuapWise forecast mode', () => {
  it('works on a copy and leaves the real budget untouched', async () => {
    const { groceries } = await setup();
    const realDb = db.getDatabase();
    const before = await snapshot();
    const unassigned = cell(month, 'to-budget');
    expect(unassigned).toBe(70000);

    const status = await startForecast();
    expect('active' in status && status.active).toBe(true);
    expect(db.getDatabase()).not.toBe(realDb);

    await runMutator(() => addInflow({ amount: 80000, label: 'Adecco pay' }));
    await runMutator(() =>
      setBudget({ category: groceries, month: nextMonth, amount: 50000 }),
    );
    await sheet.waitOnSpreadsheet();
    expect(cell(month, 'to-budget')).toBe(150000);
    expect(cell(nextMonth, 'budget-' + groceries)).toBe(50000);

    // Nothing reached the real budget
    const during = Buffer.from(await sqlite.exportDatabase(realDb!)).toString(
      'base64',
    );
    expect(during).toBe(before);

    await stopForecast();
    expect(db.getDatabase()).toBe(realDb);
    expect(cell(month, 'to-budget')).toBe(unassigned);
    expect(cell(nextMonth, 'budget-' + groceries)).toBe(0);
    expect(await snapshot()).toBe(before);
  });

  it('keeps expected money in its own account, and can move it', async () => {
    const { bank } = await setup();
    await startForecast();

    let status = await runMutator(() =>
      addInflow({ amount: 39032, label: 'Adecco pay', date: month + '-12' }),
    );
    if ('error' in status) {
      throw new Error(status.error);
    }
    expect(status.inflows).toHaveLength(1);
    expect(status.inflows[0]).toMatchObject({
      amount: 39032,
      label: 'Adecco pay',
      accountId: null,
      accountName: 'Expected money',
    });

    const id = status.inflows[0].id;
    status = await runMutator(() =>
      updateInflow({ id, accountId: bank, amount: 40000 }),
    );
    if ('error' in status) {
      throw new Error(status.error);
    }
    expect(status.inflows[0]).toMatchObject({
      amount: 40000,
      accountId: bank,
      accountName: 'LCL',
    });

    status = await runMutator(() => updateInflow({ id, remove: true }));
    if ('error' in status) {
      throw new Error(status.error);
    }
    expect(status.inflows).toHaveLength(0);
  });

  it('saves a forecast as its differences and replays it', async () => {
    const { bank, groceries } = await setup();
    await startForecast();
    await runMutator(() =>
      addInflow({ amount: 80000, label: 'Adecco pay', date: month + '-20' }),
    );
    await runMutator(() =>
      setBudget({ category: groceries, month: nextMonth, amount: 50000 }),
    );
    await runMutator(async () => {
      await batchUpdateTransactions({
        added: [
          {
            id: 'pretend-laptop',
            account: bank,
            amount: -60000,
            date: month + '-25',
            category: groceries,
          },
        ],
      });
    });
    const { savedId } = await stopForecast({ save: { name: 'January plan' } });
    expect(savedId).toBeTruthy();

    const saved = await listSavedForecasts();
    expect(saved).toEqual([
      expect.objectContaining({ id: savedId, name: 'January plan' }),
    ]);

    // The real budget still has none of it
    expect(cell(nextMonth, 'budget-' + groceries)).toBe(0);
    expect(await db.getTransaction('pretend-laptop')).toBeFalsy();

    // Meanwhile, the money really arrives
    await runMutator(async () => {
      const employer = await db.insertPayee({ name: 'ADECCO FRANCE' });
      await db.insertTransaction({
        account: bank,
        amount: 79000,
        payee: employer,
        date: month + '-22',
      });
    });

    const status = await startForecast({ savedId });
    if ('error' in status) {
      throw new Error(status.error);
    }
    expect(status.name).toBe('January plan');
    expect(status.inflows).toHaveLength(1);
    expect(status.inflows[0].arrived).toMatchObject({
      amount: 79000,
      payee: 'ADECCO FRANCE',
    });
    await sheet.waitOnSpreadsheet();
    expect(cell(nextMonth, 'budget-' + groceries)).toBe(50000);
    const pretend = await db.all<{ amount: number }>(
      'SELECT amount FROM transactions WHERE amount = -60000 AND tombstone = 0',
    );
    expect(pretend).toHaveLength(1);
    await stopForecast();

    await runMutator(() =>
      updateSavedForecast({ id: savedId as string, name: 'Plan B' }),
    );
    expect((await listSavedForecasts())[0].name).toBe('Plan B');
    await runMutator(() =>
      updateSavedForecast({ id: savedId as string, remove: true }),
    );
    expect(await listSavedForecasts()).toEqual([]);
  });

  it('funds real targets inside a forecast without touching the real budget', async () => {
    const { groceries } = await setup();
    const target = targetPrefFor(groceries, 45000);
    await runMutator(() => db.update('preferences', target));

    await startForecast();
    await runMutator(() =>
      applyAutoAssign({ month: nextMonth, option: 'underfunded' }),
    );
    await sheet.waitOnSpreadsheet();
    expect(cell(nextMonth, 'budget-' + groceries)).toBe(45000);

    await stopForecast();
    await sheet.waitOnSpreadsheet();
    expect(cell(nextMonth, 'budget-' + groceries)).toBe(0);
    expect(await realPref(target.id)).toBe(target.value);
  });

  it('keeps a target set in a forecast, but not the money it assigned', async () => {
    const { groceries } = await setup();
    await startForecast();
    const target = targetPrefFor(groceries, 20000);
    await runMutator(() => db.update('preferences', target));
    await runMutator(() =>
      applyAutoAssign({ month: nextMonth, option: 'underfunded' }),
    );
    await sheet.waitOnSpreadsheet();
    expect(cell(nextMonth, 'budget-' + groceries)).toBe(20000);

    await stopForecast();
    await sheet.waitOnSpreadsheet();
    expect(await realPref(target.id)).toBe(target.value);
    expect(cell(nextMonth, 'budget-' + groceries)).toBe(0);
  });

  it('refuses expected money outside a forecast', async () => {
    await setup();
    expect(await addInflow({ amount: 100 })).toEqual({
      error: 'not-in-forecast',
    });
    expect((await getForecastStatus()).active).toBe(false);
  });
});
