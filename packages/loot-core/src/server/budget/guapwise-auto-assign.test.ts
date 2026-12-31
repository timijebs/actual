import * as db from '#server/db';
import { runMutator } from '#server/mutators';
import { createSchedule } from '#server/schedules/app';
import { createPayInNPlan } from '#server/schedules/guapwise-pay-in-n';
import * as sheet from '#server/sheet';
import {
  category,
  closeTestBudget,
  expectEveryCentAccountedFor,
  LAST_MONTH,
  NEXT_MONTH,
  openTestBudget,
  THIS_MONTH,
} from '#server/tests/guapwise-budget';
import { loadRules } from '#server/transactions/transaction-rules';
import { clearUndo, undo } from '#server/undo';
import { serializeTargets } from '#shared/guapwise-targets';
import type { GwTarget } from '#shared/guapwise-targets';

import { setBudget } from './actions';
import { app } from './app';
import { getCategoryNeeds, previewAutoAssign } from './guapwise-auto-assign';
import type { AutoAssignOption } from './guapwise-auto-assign';

beforeEach(openTestBudget);
afterEach(closeTestBudget);

async function assign(id: string, month: string, amount: number) {
  await runMutator(() => setBudget({ category: id, month, amount }));
}

async function spend(id: string, date: string, amount: number) {
  await runMutator(() =>
    db.insertTransaction({ account: 'bank', category: id, date, amount }),
  );
}

async function setTarget(id: string, ...targets: GwTarget[]) {
  await runMutator(() =>
    db.update('preferences', {
      id: `guapwise-target-${id}`,
      value: serializeTargets(targets),
    }),
  );
}

const monthly = (amount: number, extra: Partial<GwTarget> = {}): GwTarget => ({
  cadence: 'monthly',
  amount,
  mode: 'set-aside',
  ...extra,
});

/** Fills the way the Quick fill buttons do, through the app's handler. */
async function fill(
  option: AutoAssignOption,
  month = THIS_MONTH,
  categoryIds?: string[],
) {
  await sheet.waitOnSpreadsheet();
  await runMutator(() =>
    app.handlers['guapwise/auto-assign']({ month, option, categoryIds }),
  );
  await sheet.waitOnSpreadsheet();
}

async function needs(month = THIS_MONTH) {
  await sheet.waitOnSpreadsheet();
  const found = await getCategoryNeeds(month);
  return Object.fromEntries([...found].map(([id, { need }]) => [id, need]));
}

const assigned = (id: string, month = THIS_MONTH) =>
  category(month, id).assigned;

/** A monthly bill of `amount` paid from the bank, sorted into a category. */
async function addBill(
  name: string,
  categoryId: string,
  amount: number,
  start: string,
) {
  await runMutator(async () => {
    const payee = await db.insertPayee({ name });
    const id = await createSchedule({
      schedule: { name },
      conditions: [
        { op: 'is', field: 'payee', value: payee },
        { op: 'is', field: 'account', value: 'bank' },
        { op: 'is', field: 'amount', value: -amount },
        {
          op: 'is',
          field: 'date',
          value: { start, frequency: 'monthly', interval: 1, patterns: [] },
        },
      ],
    });
    // Where the app keeps a bill's category: in its own rule
    const schedule = await db.first<{ rule: string }>(
      'SELECT rule FROM schedules WHERE id = ?',
      [id],
    );
    await db.update('rules', {
      id: schedule!.rule,
      actions: JSON.stringify([
        { op: 'link-schedule', value: id },
        { op: 'set', field: 'category', value: categoryId },
      ]),
    });
  });
  await loadRules();
}

describe('Fund targets', () => {
  it('adds only what each target still needs, and doing it twice adds nothing', async () => {
    await setTarget('food', monthly(40000));
    await setTarget('rent', monthly(60000));
    await assign('food', THIS_MONTH, 15000);
    expect(await needs()).toEqual({
      food: 25000,
      rent: 60000,
      fun: 0,
      trips: 0,
    });

    const preview = await previewAutoAssign({ month: THIS_MONTH });
    expect(preview.underfunded).toBe(85000);
    expect(preview.targets).toBe(100000);

    await fill('underfunded');
    expect(assigned('food')).toBe(40000);
    expect(assigned('rent')).toBe(60000);
    expect(assigned('fun')).toBe(0);
    expect(await needs()).toEqual({ food: 0, rent: 0, fun: 0, trips: 0 });
    await fill('underfunded');
    expect(assigned('food')).toBe(40000);
    expect(assigned('rent')).toBe(60000);
    await expectEveryCentAccountedFor();
  });

  it('never takes money away from a category that has more than its target', async () => {
    await setTarget('food', monthly(10000));
    await assign('food', THIS_MONTH, 25000);
    await fill('underfunded');
    expect(assigned('food')).toBe(25000);
  });

  it('counts what is left from last month for a refill, not for a set-aside', async () => {
    await assign('food', LAST_MONTH, 12000);
    await assign('fun', LAST_MONTH, 12000);
    await setTarget('food', monthly(20000, { mode: 'refill' }));
    await setTarget('fun', monthly(20000));
    expect(await needs()).toMatchObject({ food: 8000, fun: 20000 });
  });

  it('skips paused targets, targets that start later and hidden categories', async () => {
    for (const id of ['food', 'rent', 'fun', 'trips']) {
      await setTarget(
        id,
        monthly(10000, id === 'rent' ? { from: NEXT_MONTH } : {}),
      );
    }
    await runMutator(async () => {
      await db.update('preferences', {
        id: `guapwise-snoozed-${THIS_MONTH}`,
        value: 'food',
      });
      await db.updateCategory({
        id: 'fun',
        name: 'fun',
        cat_group: 'wants',
        is_income: 0,
        hidden: 1,
      });
    });
    await fill('underfunded');
    expect(assigned('food')).toBe(0);
    expect(assigned('rent')).toBe(0);
    expect(assigned('fun')).toBe(0);
    expect(assigned('trips')).toBe(10000);
    // The pause is for one month, and the later target has begun
    expect(await needs(NEXT_MONTH)).toEqual({
      food: 10000,
      rent: 10000,
      trips: 10000,
    });
  });

  it('fills only the categories picked', async () => {
    await setTarget('food', monthly(10000));
    await setTarget('fun', monthly(5000));
    await fill('underfunded', THIS_MONTH, ['fun']);
    expect(assigned('food')).toBe(0);
    expect(assigned('fun')).toBe(5000);
  });

  it('is one step in Undo', async () => {
    await setTarget('food', monthly(40000));
    await setTarget('rent', monthly(60000));
    await assign('food', THIS_MONTH, 15000);
    clearUndo();
    await fill('underfunded');
    await runMutator(() => undo());
    await sheet.waitOnSpreadsheet();
    expect(assigned('food')).toBe(15000);
    expect(assigned('rent')).toBe(0);
  });
});

describe('scheduled bills', () => {
  it('are asked for in a category with no target, less what is there', async () => {
    await addBill('Power company', 'rent', 7500, '2017-01-20');
    expect(await needs()).toMatchObject({ rent: 7500 });
    expect((await previewAutoAssign({ month: THIS_MONTH })).bills).toBe(7500);
    await assign('rent', THIS_MONTH, 3000);
    expect(await needs()).toMatchObject({ rent: 4500 });
    await fill('underfunded');
    expect(assigned('rent')).toBe(7500);
    // Paid in January, it is asked for again in February, once
    await spend('rent', '2017-01-20', -7500);
    expect(await needs(NEXT_MONTH)).toMatchObject({ rent: 7500 });
  });

  it('are left to the target of a category that has one', async () => {
    await addBill('Power company', 'rent', 7500, '2017-01-20');
    await setTarget('rent', monthly(5000));
    expect(await needs()).toMatchObject({ rent: 5000 });
    const preview = await previewAutoAssign({ month: THIS_MONTH });
    expect(preview).toMatchObject({ bills: 0, targets: 5000 });
  });
});

describe('Pay in N', () => {
  async function buySofa() {
    const paid = await runMutator(() =>
      db.insertTransaction({
        account: 'bank',
        payee: 'shop',
        amount: -4000,
        date: '2017-01-01',
      }),
    );
    await runMutator(() =>
      createPayInNPlan({
        transactionId: paid,
        shop: 'Sofa shop',
        provider: 'Klarna',
        total: 12000,
        count: 3,
        every: 'month',
        category: 'fun',
      }),
    );
    await loadRules();
  }

  it('asks for each instalment once, in its own month', async () => {
    await buySofa();
    // The first is paid already; its money is missing from the category
    await assign('fun', THIS_MONTH, 4000);
    expect(await needs()).toMatchObject({ fun: 0 });
    expect(await needs(NEXT_MONTH)).toMatchObject({ fun: 4000 });
    expect(await needs('2017-03')).toMatchObject({ fun: 4000 });
    expect(await needs('2017-04')).toMatchObject({ fun: 0 });
  });

  it('comes on top of a target', async () => {
    await buySofa();
    await setTarget('fun', monthly(5000));
    expect(await needs()).toMatchObject({ fun: 9000 });
    expect(await needs(NEXT_MONTH)).toMatchObject({ fun: 9000 });
    expect(await needs('2017-04')).toMatchObject({ fun: 5000 });
  });
});

describe('the other Quick fill choices', () => {
  beforeEach(async () => {
    await assign('food', '2016-10', 9000);
    await assign('food', '2016-11', 12000);
    await assign('food', LAST_MONTH, 30000);
    await spend('food', '2016-10-10', -6000);
    await spend('food', '2016-11-10', -3000);
    await spend('food', '2016-12-10', -21000);
  });

  it.each([
    ['assigned-last-month', 30000],
    ['spent-last-month', 21000],
    ['average-assigned', 17000],
    ['average-spent', 10000],
  ] as const)('%s', async (option, expected) => {
    await sheet.waitOnSpreadsheet();
    const preview = await previewAutoAssign({ month: THIS_MONTH });
    expect(preview[option]).toBe(expected);
    await fill(option);
    expect(assigned('food')).toBe(expected);
    await expectEveryCentAccountedFor();
  });

  it('empties what is available, or what was assigned', async () => {
    await assign('food', THIS_MONTH, 5000);
    // 21,000 rolled in and 5,000 assigned: taking it all back out
    expect(category(THIS_MONTH, 'food').available).toBe(26000);
    await fill('reset-available');
    expect(category(THIS_MONTH, 'food').available).toBe(0);
    expect(assigned('food')).toBe(-21000);
    await fill('reset-assigned');
    expect(assigned('food')).toBe(0);
    await expectEveryCentAccountedFor();
  });

  it('leaves an overspent category alone when emptying', async () => {
    await assign('fun', THIS_MONTH, 1000);
    await spend('fun', '2017-01-10', -2500);
    await fill('reset-available');
    expect(category(THIS_MONTH, 'fun')).toEqual({
      assigned: 1000,
      activity: -2500,
      available: -1500,
    });
  });
});
