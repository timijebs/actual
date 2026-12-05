import { describe, expect, it } from 'vitest';

import {
  evaluateTarget,
  nextDueDate,
  readTarget,
  targetFromTemplates,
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
});
