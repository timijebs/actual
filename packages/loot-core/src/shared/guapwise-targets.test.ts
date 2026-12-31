import { describe, expect, it } from 'vitest';

import {
  evaluateTarget,
  isTargetActive,
  nextDueDate,
  nextWeeklyDate,
  readTarget,
  readTargets,
  replaceTarget,
  serializeTargets,
  targetForMonth,
  targetFromTemplates,
  weeklyDates,
} from './guapwise-targets';
import type { GwTarget } from './guapwise-targets';

const now = '2026-12';
const month = (overrides: Partial<Parameters<typeof evaluateTarget>[1]>) => ({
  month: now,
  currentMonth: now,
  budgeted: 0,
  carried: 0,
  balance: 0,
  ...overrides,
});

// The numbers below are the ones YNAB showed for the same budget.
describe('evaluateTarget', () => {
  const groceries: GwTarget = {
    cadence: 'monthly',
    amount: 3000,
    mode: 'refill',
    day: null,
  };

  it('adds Pay in N instalments on top of what the target asks', () => {
    const shopping: GwTarget = {
      cadence: 'monthly',
      amount: 4000,
      mode: 'set-aside',
      day: null,
    };
    // Assigned 40 for the target, a 35 instalment is due too.
    const result = evaluateTarget(
      shopping,
      month({ budgeted: 4000, balance: 4000, extra: 3500 }),
    );
    expect(result).toMatchObject({
      amount: 7500,
      cost: 7500,
      need: 3500,
      extra: 3500,
    });
    const capped = evaluateTarget(
      { ...groceries, cap: 1000 },
      month({ extra: 500 }),
    );
    expect(capped.cost).toBe(1500);
  });

  it('tops a refill target up from what is there this month', () => {
    const result = evaluateTarget(
      groceries,
      month({ carried: 1000, balance: 1000 }),
    );
    expect(result.need).toBe(2000);
  });

  it('asks a future month for the full refill amount', () => {
    const result = evaluateTarget(
      groceries,
      month({ month: '2027-01', carried: 1000, balance: 1000 }),
    );
    expect(result.need).toBe(3000);
  });

  it('adds a set-aside amount again, due on its day', () => {
    const claude: GwTarget = {
      cadence: 'monthly',
      amount: 2160,
      mode: 'set-aside',
      day: 24,
    };
    const result = evaluateTarget(
      claude,
      month({ month: '2027-01', budgeted: 10, balance: 10 }),
    );
    expect(result.need).toBe(2150);
    expect(result.dueDay).toBe(24);
  });

  it('spreads a balance target over the months left', () => {
    const moat: GwTarget = {
      cadence: 'custom',
      amount: 350000,
      mode: 'balance',
      due: '2027-10-31',
    };
    const december = evaluateTarget(
      moat,
      month({ carried: 45000, budgeted: 5000, balance: 50000 }),
    );
    expect(december.amount).toBe(27728);
    expect(december.need).toBe(22728);
    expect(december.isBalance).toBe(true);
    expect(december.progress).toBe(14);
    const january = evaluateTarget(
      moat,
      month({ month: '2027-01', carried: 50000, balance: 50000 }),
    );
    expect(january.need).toBe(30000);
  });

  it('asks for nothing while snoozed', () => {
    const result = evaluateTarget(groceries, month({ isSnoozed: true }));
    expect(result.amount).toBe(3000);
    expect(result.need).toBe(0);
  });

  it('counts each chosen weekday in the month', () => {
    const weekly: GwTarget = {
      cadence: 'weekly',
      amount: 1000,
      mode: 'set-aside',
      weekday: 4,
    };
    // December 2026 has five Thursdays.
    expect(evaluateTarget(weekly, month({})).amount).toBe(5000);
  });

  it('counts only every other week for a two-weekly target', () => {
    const payday: GwTarget = {
      cadence: 'weekly',
      amount: 5000,
      mode: 'set-aside',
      weekday: 5,
      every: 2,
      anchor: '2026-12-11',
    };
    // Fridays in December 2026: 4, 11, 18, 25. Every other one from the 11th.
    expect(weeklyDates(payday, '2026-12')).toEqual([
      '2026-12-11',
      '2026-12-25',
    ]);
    expect(evaluateTarget(payday, month({})).amount).toBe(10000);
    // The pattern runs back in time as well as forward.
    expect(weeklyDates(payday, '2026-11')).toEqual([
      '2026-11-13',
      '2026-11-27',
    ]);
    // January 2027: 8 and 22; a month with three of them happens too.
    expect(weeklyDates(payday, '2027-01')).toEqual([
      '2027-01-08',
      '2027-01-22',
    ]);
    expect(weeklyDates({ ...payday, anchor: '2027-01-01' }, '2027-01')).toEqual(
      ['2027-01-01', '2027-01-15', '2027-01-29'],
    );
    expect(nextWeeklyDate(payday, '2026-12-12')).toBe('2026-12-25');
    expect(nextWeeklyDate(payday, '2026-12-11')).toBe('2026-12-11');
  });

  it('spaces a four-weekly target four weeks apart', () => {
    const fourWeekly: GwTarget = {
      cadence: 'weekly',
      amount: 2000,
      mode: 'set-aside',
      weekday: 1,
      every: 4,
      anchor: '2026-12-07',
    };
    expect(weeklyDates(fourWeekly, '2026-12')).toEqual(['2026-12-07']);
    expect(weeklyDates(fourWeekly, '2027-01')).toEqual(['2027-01-04']);
    expect(weeklyDates(fourWeekly, '2027-02')).toEqual(['2027-02-01']);
    expect(weeklyDates(fourWeekly, '2027-03')).toEqual([
      '2027-03-01',
      '2027-03-29',
    ]);
  });

  it('tops a refill up by no more than its monthly limit', () => {
    const clothes: GwTarget = {
      cadence: 'monthly',
      amount: 30000,
      mode: 'refill',
      day: null,
      cap: 10000,
    };
    // Empty: only the limit is asked for this month.
    const empty = evaluateTarget(clothes, month({}));
    expect(empty.amount).toBe(10000);
    expect(empty.need).toBe(10000);
    expect(empty.cost).toBe(10000);
    // Nearly full: only the gap.
    const nearlyFull = evaluateTarget(
      clothes,
      month({ carried: 25000, balance: 25000 }),
    );
    expect(nearlyFull.amount).toBe(30000);
    expect(nearlyFull.need).toBe(5000);
    expect(nearlyFull.progress).toBe(83);
    // Half way: the limit again, and what's assigned counts.
    const halfWay = evaluateTarget(
      clothes,
      month({ carried: 15000, budgeted: 4000, balance: 19000 }),
    );
    expect(halfWay.amount).toBe(25000);
    expect(halfWay.need).toBe(6000);
    // Full: nothing.
    expect(
      evaluateTarget(clothes, month({ carried: 32000, balance: 32000 })).need,
    ).toBe(0);
    // A future month expects this month's money to be spent first.
    expect(
      evaluateTarget(
        clothes,
        month({ month: '2027-01', carried: 25000, balance: 25000 }),
      ).need,
    ).toBe(10000);
  });

  it('ignores a limit on a target that adds the full amount', () => {
    const result = evaluateTarget(
      {
        cadence: 'monthly',
        amount: 30000,
        mode: 'set-aside',
        day: null,
        cap: 10000,
      },
      month({}),
    );
    expect(result.need).toBe(30000);
    expect(result.cost).toBe(30000);
  });

  it('starts a yearly target over after its date', () => {
    const insurance: GwTarget = {
      cadence: 'yearly',
      amount: 12000,
      mode: 'set-aside',
      due: '2026-06-15',
    };
    expect(nextDueDate(insurance, now)).toBe('2027-06-15');
    const result = evaluateTarget(insurance, month({}));
    expect(result.amount).toBe(1715);
    expect(result.dueMonth).toBe('2027-06');
  });

  it('comes back to the 31st after a shorter month', () => {
    const endOfMonth: GwTarget = {
      cadence: 'custom',
      amount: 1000,
      mode: 'set-aside',
      due: '2026-12-31',
      repeat: { every: 1, unit: 'month' },
    };
    expect(nextDueDate(endOfMonth, '2027-01')).toBe('2027-01-31');
    expect(nextDueDate(endOfMonth, '2027-02')).toBe('2027-02-28');
    expect(nextDueDate(endOfMonth, '2027-03')).toBe('2027-03-31');
    const leapDay: GwTarget = {
      cadence: 'yearly',
      amount: 1000,
      mode: 'set-aside',
      due: '2024-02-29',
    };
    expect(nextDueDate(leapDay, '2027-01')).toBe('2027-02-28');
    expect(nextDueDate(leapDay, '2028-01')).toBe('2028-02-29');
  });
});

describe('readTarget', () => {
  it('rejects broken values', () => {
    expect(readTarget(undefined)).toBeNull();
    expect(readTarget('nope')).toBeNull();
    expect(readTarget('{"cadence":"monthly"}')).toBeNull();
  });

  it('reads a saved target', () => {
    expect(
      readTarget(
        '{"cadence":"custom","amount":350000,"mode":"balance","due":"2027-10-31"}',
      ),
    ).toMatchObject({ cadence: 'custom', amount: 350000, due: '2027-10-31' });
  });

  it('reads every-N-weeks and a refill limit', () => {
    expect(
      readTarget(
        '{"cadence":"weekly","amount":5000,"mode":"set-aside","weekday":5,"every":2,"anchor":"2026-12-11"}',
      ),
    ).toMatchObject({ every: 2, anchor: '2026-12-11' });
    expect(
      readTarget(
        '{"cadence":"monthly","amount":30000,"mode":"refill","cap":10000}',
      ),
    ).toMatchObject({ mode: 'refill', cap: 10000 });
    expect(
      readTarget(
        '{"cadence":"monthly","amount":30000,"mode":"refill","cap":-5,"every":0,"anchor":"soon"}',
      ),
    ).toMatchObject({ cap: null, every: undefined, anchor: null });
  });
});

describe('a target that starts in a later month', () => {
  const laundry: GwTarget = {
    cadence: 'monthly',
    amount: 5000,
    mode: 'set-aside',
    from: '2027-01',
  };

  it('does not apply before its first month', () => {
    expect(isTargetActive(laundry, '2026-12')).toBe(false);
    expect(isTargetActive(laundry, '2026-01')).toBe(false);
  });

  it('applies from its first month on', () => {
    expect(isTargetActive(laundry, '2027-01')).toBe(true);
    expect(isTargetActive(laundry, '2027-02')).toBe(true);
    expect(isTargetActive(laundry, '2028-06')).toBe(true);
  });

  it('applies to every month when it has no start', () => {
    const always: GwTarget = { ...laundry, from: null };
    expect(isTargetActive(always, '2020-01')).toBe(true);
    expect(isTargetActive({ ...laundry, from: undefined }, '2026-12')).toBe(
      true,
    );
    expect(isTargetActive(null, '2026-12')).toBe(false);
  });

  it('keeps the start when read back, and drops a broken one', () => {
    const saved = JSON.stringify(laundry);
    expect(readTarget(saved)?.from).toBe('2027-01');
    expect(
      readTarget(
        '{"cadence":"monthly","amount":5000,"mode":"set-aside","from":"soon"}',
      )?.from,
    ).toBeNull();
    expect(
      readTarget('{"cadence":"monthly","amount":5000,"mode":"set-aside"}')
        ?.from,
    ).toBeNull();
  });
});

describe('targetFromTemplates', () => {
  it('reads the templates GuapWise used to write', () => {
    const monthly = { type: 'simple', directive: 'template', monthly: 21.6 };
    const byDate = {
      type: 'by',
      directive: 'template',
      amount: 3500,
      month: '2027-10',
    };
    expect(targetFromTemplates([monthly])).toMatchObject({
      cadence: 'monthly',
      amount: 2160,
      mode: 'set-aside',
    });
    expect(targetFromTemplates([byDate])).toMatchObject({
      mode: 'balance',
      amount: 350000,
      due: '2027-10-31',
    });
  });

  it('reads "up to" and every-N-weeks templates', () => {
    const upTo = {
      type: 'simple',
      directive: 'template',
      monthly: 50,
      limit: { amount: 300, hold: false, period: 'monthly' },
    };
    const twoWeekly = {
      type: 'periodic',
      directive: 'template',
      amount: 25,
      period: { period: 'week', amount: 2 },
      starting: '2026-12-11',
    };
    expect(targetFromTemplates([upTo])).toMatchObject({
      mode: 'refill',
      amount: 30000,
      cap: 5000,
    });
    expect(targetFromTemplates([twoWeekly])).toMatchObject({
      cadence: 'weekly',
      amount: 2500,
      weekday: 5,
      every: 2,
      anchor: '2026-12-11',
    });
  });
});

describe('a one-off date that has passed', () => {
  const laundry: GwTarget = {
    cadence: 'custom',
    amount: 5000,
    mode: 'set-aside',
    due: '2027-01-05',
    repeat: null,
    from: '2027-01',
  };

  it('asks for it in its month', () => {
    const result = evaluateTarget(
      laundry,
      month({ month: '2027-01', currentMonth: '2026-12' }),
    );
    expect(result.need).toBe(5000);
    expect(result.overdue ?? null).toBeNull();
  });

  it('is not "reached" the month after, with nothing set aside', () => {
    const result = evaluateTarget(
      laundry,
      month({ month: '2027-02', currentMonth: '2026-12' }),
    );
    expect(result.need).toBe(0);
    expect(result.overdue).toBe('2027-01-05');
    expect(result.progress).toBe(0);
  });

  it('starts over when it repeats', () => {
    const repeating: GwTarget = {
      ...laundry,
      repeat: { every: 4, unit: 'month' },
    };
    const result = evaluateTarget(
      repeating,
      month({ month: '2027-02', currentMonth: '2026-12' }),
    );
    expect(result.overdue ?? null).toBeNull();
    expect(result.dueMonth).toBe('2027-05');
    expect(result.need).toBe(1250);
  });
});

describe('targets that change from a month on', () => {
  const before: GwTarget = {
    cadence: 'monthly',
    amount: 3000,
    mode: 'set-aside',
    from: null,
  };
  const after: GwTarget = {
    cadence: 'monthly',
    amount: 5000,
    mode: 'set-aside',
    from: '2027-03',
  };

  it('uses each target from its month until the next one', () => {
    const targets = [after, before];
    expect(targetForMonth(targets, '2027-02')).toBe(before);
    expect(targetForMonth(targets, '2027-03')).toBe(after);
    expect(targetForMonth(targets, '2028-01')).toBe(after);
    expect(targetForMonth([after], '2027-02')).toBeNull();
  });

  it('saves one target as before, and several as a list', () => {
    expect(readTarget(serializeTargets([before]))).toEqual(
      readTargets(serializeTargets([before]))[0],
    );
    const both = readTargets(serializeTargets([after, before]));
    expect(both.map(target => target.amount)).toEqual([3000, 5000]);
    expect(serializeTargets([])).toBe('');
    expect(readTargets('')).toEqual([]);
  });

  it('adds, edits and deletes one target without touching the others', () => {
    const added = replaceTarget([before], null, after);
    expect(added.map(target => target.amount)).toEqual([3000, 5000]);
    const edited = replaceTarget(added, added[1], { ...after, amount: 6000 });
    expect(edited.map(target => target.amount)).toEqual([3000, 6000]);
    const deleted = replaceTarget(edited, edited[0], null);
    expect(deleted.map(target => target.amount)).toEqual([6000]);
    // Moving a target onto another's month replaces that one
    const moved = replaceTarget(added, added[0], {
      ...before,
      from: '2027-03',
    });
    expect(moved.map(target => target.amount)).toEqual([3000]);
  });
});
