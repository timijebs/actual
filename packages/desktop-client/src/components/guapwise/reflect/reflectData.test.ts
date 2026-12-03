import { describe, expect, it } from 'vitest';

import {
  average,
  buildBreakdown,
  buildGroupMonths,
  buildIncomeExpenseTable,
  buildInflowCategories,
  buildMonthTotals,
  buildNetWorth,
  matchRange,
  rangeMonths,
  shiftRange,
} from './reflectData';
import type { CategoryMeta, GroupMeta } from './reflectData';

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
