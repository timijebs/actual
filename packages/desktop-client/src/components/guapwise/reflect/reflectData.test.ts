import { describe, expect, it } from 'vitest';

import {
  average,
  buildBreakdown,
  buildMonthTotals,
  buildNetWorth,
  rangeMonths,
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
