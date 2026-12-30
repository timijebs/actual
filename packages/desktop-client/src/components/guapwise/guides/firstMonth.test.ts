import {
  doneByFacts,
  FIRST_MONTH_STEPS,
  firstMonthProgress,
  NEW_FIRST_MONTH,
  parseFirstMonth,
  shouldOfferFirstMonth,
  stepsForPath,
} from './firstMonth';
import type { FirstMonthFacts, FirstMonthState } from './firstMonth';

const emptyBudget: FirstMonthFacts = {
  accounts: 0,
  transactions: 0,
  categorised: 0,
  uncategorised: 0,
  unassigned: 0,
  assigned: 0,
  schedules: 0,
  targets: 0,
  datedTargets: 0,
  hasMovedMoney: false,
  read: [],
};

const started: FirstMonthState = {
  ...NEW_FIRST_MONTH,
  path: 'new',
  startedAt: '2026-12-30',
};

describe('the guided first month', () => {
  it('counts the money as handed out with a little left over', () => {
    const facts = { ...emptyBudget, assigned: 66341 };
    expect(doneByFacts({ ...facts, unassigned: 10 })).toContain('assign');
    expect(doneByFacts({ ...facts, unassigned: 40000 })).not.toContain(
      'assign',
    );
    expect(doneByFacts({ ...facts, unassigned: -500 })).not.toContain('assign');
  });

  it('gives beginners the basics, and others a shorter way', () => {
    const ids = (path: 'new' | 'budgeted' | 'switching') =>
      stepsForPath(path).map(step => step.id);
    expect(ids('new')).toContain('what-is');
    expect(ids('new')).toContain('categories');
    expect(ids('new')).not.toContain('names');
    expect(ids('budgeted')).not.toContain('what-is');
    expect(ids('budgeted')[0]).toBe('accounts');
    expect(ids('switching')[0]).toBe('names');
  });

  it('comes in the order of the days', () => {
    const days = FIRST_MONTH_STEPS.map(step => step.day);
    expect(days).toEqual([...days].sort((a, b) => a - b));
  });

  it('ticks nothing in an empty budget', () => {
    expect(doneByFacts(emptyBudget)).toEqual([]);
  });

  it('does not take numbers that are still loading for zero', () => {
    expect(
      doneByFacts({
        ...emptyBudget,
        assigned: 5000,
        unassigned: null,
        categorised: 3,
        uncategorised: null,
      }),
    ).toEqual([]);
  });

  it('ticks what the budget shows is done', () => {
    expect(
      doneByFacts({
        ...emptyBudget,
        accounts: 2,
        transactions: 4,
        categorised: 4,
        assigned: 100000,
        schedules: 1,
        targets: 1,
        read: ['weekly-five'],
      }),
    ).toEqual([
      'accounts',
      'transactions',
      'sort',
      'assign',
      'bills',
      'targets',
      'weekly',
    ]);
  });

  it('counts sorting as done from ten, even with more left', () => {
    const facts = { ...emptyBudget, transactions: 200, uncategorised: 50 };
    expect(doneByFacts({ ...facts, categorised: 9 })).not.toContain('sort');
    expect(doneByFacts({ ...facts, categorised: 10 })).toContain('sort');
  });

  it('shows the first step that is neither done nor skipped', () => {
    const progress = firstMonthProgress(
      { ...started, done: ['what-is'], skipped: ['accounts'] },
      '2026-12-30',
    );
    expect(progress?.current?.id).toBe('transactions');
    expect(progress?.doneCount).toBe(1);
    expect(progress?.daysUntil).toBe(0);
  });

  it('waits for the day of the next step, over the new year too', () => {
    const state: FirstMonthState = {
      ...started,
      done: ['what-is', 'accounts', 'transactions', 'sort', 'categories'],
    };
    expect(firstMonthProgress(state, '2026-12-30')?.daysUntil).toBe(2);
    expect(firstMonthProgress(state, '2027-01-01')?.daysUntil).toBe(0);
    expect(firstMonthProgress(state, '2027-02-15')?.daysUntil).toBe(0);
  });

  it('has no current step once all are done or skipped', () => {
    const all = FIRST_MONTH_STEPS.map(step => step.id);
    expect(
      firstMonthProgress({ ...started, done: all }, '2027-01-30')?.current,
    ).toBeNull();
  });

  it('reads back what it saved, and nothing it does not know', () => {
    expect(parseFirstMonth(JSON.stringify(started))).toEqual(started);
    expect(parseFirstMonth(undefined)).toBeNull();
    expect(parseFirstMonth('')).toBeNull();
    expect(parseFirstMonth('nonsense')).toBeNull();
    expect(
      parseFirstMonth('{"path":"other","startedAt":5,"done":["accounts","x"]}'),
    ).toEqual({ ...NEW_FIRST_MONTH, done: ['accounts'] });
  });

  it('is offered to new and freshly imported budgets only', () => {
    const today = '2026-12-30';
    const offer = (oldestTransaction: string | null, wasJustImported = false) =>
      shouldOfferFirstMonth({ oldestTransaction, today, wasJustImported });
    expect(offer(null)).toBe(true);
    expect(offer('2026-12-01')).toBe(true);
    expect(offer('2025-01-01')).toBe(false);
    expect(offer('2025-01-01', true)).toBe(true);
  });
});
