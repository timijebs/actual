import { describe, expect, it } from 'vitest';

import {
  average,
  baselineMonths,
  buildBreakdown,
  buildCategoryAverages,
  buildGroupMonths,
  buildIncomeExpenseTable,
  buildInflowCategories,
  buildMonthTotals,
  buildNetWorth,
  matchRange,
  monthlySpendingAverage,
  monthsWithData,
  rangeMonths,
  readRangeChoice,
  resolveRange,
  shiftRange,
  stepRange,
} from './reflectData';
import type { CategoryMeta, GroupMeta, RangeChoice } from './reflectData';

const categories = new Map<string, CategoryMeta>([
  ['food', { id: 'food', name: 'Food', group: 'g1', isIncome: false }],
  ['rent', { id: 'rent', name: 'Rent', group: 'g1', isIncome: false }],
  ['fun', { id: 'fun', name: 'Fun', group: 'g2', isIncome: false }],
  ['pay', { id: 'pay', name: 'Salary', group: 'inc', isIncome: true }],
]);
const groups = new Map<string, GroupMeta>([
  ['g1', { id: 'g1', name: 'Bills' }],
  ['g2', { id: 'g2', name: 'Wants' }],
  ['inc', { id: 'inc', name: 'Income' }],
]);

describe('rangeMonths', () => {
  it('handles the presets', () => {
    expect(rangeMonths('this-month', '2026-12', '2024-03')).toEqual({
      start: '2026-12',
      end: '2026-12',
    });
    expect(rangeMonths('latest-3', '2026-02', '2024-03')).toEqual({
      start: '2025-12',
      end: '2026-02',
    });
    expect(rangeMonths('last-year', '2026-12', '2024-03')).toEqual({
      start: '2025-01',
      end: '2025-12',
    });
    expect(rangeMonths('all', '2026-12', '2024-03')).toEqual({
      start: '2024-03',
      end: '2026-12',
    });
  });
});

describe('buildBreakdown', () => {
  it('sums spending per group, nets refunds and skips income', () => {
    const result = buildBreakdown(
      [
        { month: '2026-11', category: 'food', amount: -3000 },
        { month: '2026-12', category: 'food', amount: 1000 },
        { month: '2026-12', category: 'rent', amount: -8000 },
        { month: '2026-12', category: 'fun', amount: -1000 },
        { month: '2026-12', category: 'pay', amount: 50000 },
        { month: '2026-12', category: null, amount: -999 },
      ],
      categories,
      groups,
    );
    expect(result.total).toBe(11000);
    expect(result.groups.map(g => [g.name, g.total])).toEqual([
      ['Bills', 10000],
      ['Wants', 1000],
    ]);
    expect(result.groups[0].categories.map(c => c.name)).toEqual([
      'Rent',
      'Food',
    ]);
    expect(result.groups[0].share).toBeCloseTo(10 / 11);
  });

  it('drops categories with only refunds', () => {
    const result = buildBreakdown(
      [{ month: '2026-12', category: 'fun', amount: 500 }],
      categories,
      groups,
    );
    expect(result).toEqual({ total: 0, groups: [] });
  });
});

describe('buildMonthTotals', () => {
  it('splits income and spending per month, including empty months', () => {
    const result = buildMonthTotals(
      [
        { month: '2026-11', category: 'pay', amount: 50000 },
        { month: '2026-11', category: 'food', amount: -2000 },
        { month: '2026-12', category: 'fun', amount: -1000 },
      ],
      categories,
      ['2026-10', '2026-11', '2026-12'],
    );
    expect(result).toEqual([
      { month: '2026-10', income: 0, expense: 0, net: 0 },
      { month: '2026-11', income: 50000, expense: 2000, net: 48000 },
      { month: '2026-12', income: 0, expense: 1000, net: -1000 },
    ]);
  });
});

describe('buildNetWorth', () => {
  it('keeps running balances and splits assets from debts', () => {
    const result = buildNetWorth(
      [
        { month: '2026-01', account: 'bank', amount: 10000 },
        { month: '2026-01', account: 'card', amount: -3000 },
        { month: '2026-11', account: 'bank', amount: 5000 },
        { month: '2026-12', account: 'card', amount: 3000 },
      ],
      ['2026-11', '2026-12'],
    );
    expect(result).toEqual([
      { month: '2026-11', assets: 15000, debts: -3000, netWorth: 12000 },
      { month: '2026-12', assets: 15000, debts: 0, netWorth: 15000 },
    ]);
  });
});

describe('average', () => {
  it('rounds and handles empty lists', () => {
    expect(average([])).toBe(0);
    expect(average([1, 2])).toBe(2);
  });
});

describe('shiftRange and matchRange', () => {
  it('moves by the range length and recognises presets', () => {
    expect(shiftRange('2026-10', '2026-12', -1)).toEqual({
      start: '2026-07',
      end: '2026-09',
    });
    expect(shiftRange('2026-11', '2026-11', 1)).toEqual({
      start: '2026-12',
      end: '2026-12',
    });
    expect(matchRange('2026-10', '2026-12', '2026-12', '2024-01')).toBe(
      'latest-3',
    );
    expect(matchRange('2026-07', '2026-09', '2026-12', '2024-01')).toBe(null);
  });
});

describe('buildInflowCategories', () => {
  it('lists categories that took in more than they spent', () => {
    expect(
      buildInflowCategories(
        [
          { month: '2026-12', category: 'fun', amount: 3600 },
          { month: '2026-12', category: 'food', amount: -100 },
          { month: '2026-12', category: 'pay', amount: 9000 },
        ],
        categories,
      ),
    ).toEqual({
      total: 3600,
      items: [{ id: 'fun', name: 'Fun', total: 3600 }],
    });
  });
});

describe('buildGroupMonths', () => {
  it('splits monthly spending by group, biggest group first', () => {
    const result = buildGroupMonths(
      [
        { month: '2026-11', category: 'food', amount: -1000 },
        { month: '2026-11', category: 'fun', amount: -3000 },
        { month: '2026-12', category: 'rent', amount: -500 },
        { month: '2026-12', category: 'fun', amount: 200 },
      ],
      categories,
      ['2026-11', '2026-12'],
    );
    expect(result.groupIds).toEqual(['g2', 'g1']);
    expect(result.data).toEqual([
      { month: '2026-11', total: 4000, g1: 1000, g2: 3000 },
      { month: '2026-12', total: 500, g1: 500, g2: 0 },
    ]);
  });
});

describe('buildIncomeExpenseTable', () => {
  it('builds income by payee and spending by group', () => {
    const table = buildIncomeExpenseTable({
      payeeRows: [
        { month: '2026-11', payee: 'boss', amount: 50000 },
        { month: '2026-12', payee: 'boss', amount: 40000 },
      ],
      categoryRows: [
        { month: '2026-11', category: 'rent', amount: -8000 },
        { month: '2026-12', category: 'food', amount: -2000 },
        { month: '2026-12', category: 'pay', amount: 90000 },
      ],
      categories,
      groupOrder: [
        { id: 'g1', name: 'Bills', categoryIds: ['food', 'rent'] },
        { id: 'g2', name: 'Wants', categoryIds: ['fun'] },
      ],
      months: ['2026-11', '2026-12'],
      payeeName: id => (id === 'boss' ? 'Employer' : ''),
    });
    expect(table.income.rows.map(r => [r.name, r.values, r.total])).toEqual([
      ['Employer', [50000, 40000], 90000],
    ]);
    expect(table.expense.groups).toHaveLength(1);
    expect(table.expense.groups[0].rows.map(r => r.name)).toEqual([
      'Food',
      'Rent',
    ]);
    expect(table.expense.total.values).toEqual([-8000, -2000]);
    expect(table.net.values).toEqual([42000, 38000]);
    expect(table.net.average).toBe(40000);
  });
});

describe('range choice', () => {
  it('reads presets and custom ranges, and falls back', () => {
    expect(readRangeChoice(null)).toEqual({ preset: 'latest-6' });
    expect(readRangeChoice('{"preset":"latest-12"}')).toEqual({
      preset: 'latest-12',
    });
    expect(readRangeChoice('{"start":"2026-09","end":"2026-03"}')).toEqual({
      start: '2026-03',
      end: '2026-09',
    });
    expect(readRangeChoice('nonsense')).toEqual({ preset: 'latest-6' });
  });

  it('keeps a custom range inside this month', () => {
    expect(
      resolveRange({ start: '2026-10', end: '2027-03' }, '2026-12', '2025-01'),
    ).toEqual({ start: '2026-10', end: '2026-12' });
    expect(resolveRange({ preset: 'latest-3' }, '2026-12', '2025-01')).toEqual({
      start: '2026-10',
      end: '2026-12',
    });
  });

  it('steps forward past this month and back to where it was', () => {
    const step = (choice: RangeChoice, direction: 1 | -1) =>
      stepRange(choice, direction, '2026-12', '2024-01');
    const autumn = { start: '2026-09', end: '2026-11' };
    const next = step(autumn, 1);
    expect(resolveRange(next, '2026-12', '2024-01')).toEqual({
      start: '2026-12',
      end: '2026-12',
    });
    expect(step(next, -1)).toEqual(autumn);
    expect(step(step({ preset: 'latest-6' }, -1), 1)).toEqual({
      preset: 'latest-6',
    });
  });

  it('leaves out the months before the budget began', () => {
    const range = { start: '2026-07', end: '2026-12' };
    expect(monthsWithData(range, '2026-11')).toEqual({
      start: '2026-11',
      end: '2026-12',
    });
    expect(monthsWithData(range, '2025-01')).toEqual(range);
    expect(monthsWithData(range, '2027-01')).toEqual(range);
  });

  it('compares with the 12 months before, or fewer', () => {
    expect(baselineMonths('2026-10', '2025-01')).toHaveLength(12);
    expect(baselineMonths('2026-10', '2026-07')).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
    ]);
    expect(baselineMonths('2026-07', '2026-07')).toEqual([]);
  });
});

describe('buildCategoryAverages', () => {
  const categories = new Map([
    ['food', { id: 'food', name: 'Food', group: 'g', isIncome: false }],
    ['shop', { id: 'shop', name: 'Shopping', group: 'g', isIncome: false }],
    ['pay', { id: 'pay', name: 'Salary', group: 'i', isIncome: true }],
    ['new', { id: 'new', name: 'New', group: 'g', isIncome: false }],
  ]);
  const row = (month: string, category: string, amount: number) => ({
    month,
    category,
    amount,
  });
  const input = {
    outRows: [
      row('2026-11', 'new', -5000),
      row('2026-11', 'food', -30000),
      row('2026-12', 'food', -30000),
      row('2026-12', 'shop', -20000),
    ],
    inRows: [row('2026-12', 'shop', 20000), row('2026-12', 'pay', 200000)],
    baselineOut: [
      row('2026-09', 'food', -50000),
      row('2026-09', 'shop', -4000),
      // Only one month before: too little to compare with
      row('2026-10', 'new', -100),
    ],
    baselineIn: [],
    months: 2,
    baseline: ['2026-07', '2026-08', '2026-09', '2026-10'],
    categories,
  };

  it('nets refunds out by default', () => {
    const rows = buildCategoryAverages({ ...input, isInAndOut: false });
    expect(rows.map(each => each.id)).toEqual(['food', 'new']);
    // Food from September: 50,000 over 2 months
    expect(rows[0]).toMatchObject({ perMonth: 30000, usual: 25000 });
    expect(rows[0].change).toBeCloseTo(0.2);
    expect(rows[1]).toMatchObject({ usual: null, change: null });
  });

  it('shows money out and in apart, so refunds hide nothing', () => {
    const rows = buildCategoryAverages({ ...input, isInAndOut: true });
    expect(rows.map(each => each.id)).toEqual(['food', 'shop', 'new']);
    expect(rows[1]).toMatchObject({
      out: 20000,
      in: 20000,
      perMonth: 10000,
      usual: 2000,
    });
    expect(rows[1].change).toBeCloseTo(4);
  });
});

describe('monthlySpendingAverage', () => {
  const rows = [
    { month: '2026-09', amount: -9000 },
    { month: '2026-10', amount: -6000 },
    { month: '2026-11', amount: -3000 },
    { month: '2026-12', amount: -100000 },
  ];
  it('averages the full months before', () => {
    expect(monthlySpendingAverage(rows, '2026-12', 3, '2025-01')).toBe(6000);
    expect(monthlySpendingAverage(rows, '2026-12', 12, '2025-01')).toBe(1500);
  });
  it('counts only the months the budget has', () => {
    expect(monthlySpendingAverage(rows, '2026-12', 12, '2026-09')).toBe(6000);
    expect(monthlySpendingAverage(rows, '2026-09', 3, '2026-09')).toBeNull();
  });
});
