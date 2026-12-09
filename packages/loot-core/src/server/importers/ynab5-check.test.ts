import { describe, expect, it } from 'vitest';

import { compareImport } from './ynab5-check';
import type { ImportedNumbers } from './ynab5-check';
import type { Budget } from './ynab5-types';

function exportOf(parts: Record<string, unknown>) {
  return {
    accounts: [],
    category_groups: [],
    categories: [],
    months: [],
    ...parts,
  } as unknown as Budget;
}

function ynabCategory(
  id: string,
  name: string,
  numbers: { budgeted: number; activity: number; balance: number },
  groupId = 'g1',
) {
  return { id, name, category_group_id: groupId, deleted: false, ...numbers };
}

const groups = [
  { id: 'g1', name: 'Bills', deleted: false },
  { id: 'cc', name: 'Credit Card Payments', deleted: false },
];

describe('compareImport', () => {
  it('reports a clean import when every number matches', () => {
    const data = exportOf({
      category_groups: groups,
      categories: [{ id: 'c1', name: 'Rent', deleted: false }],
      accounts: [{ name: 'LCL', balance: 1234560, deleted: false }],
      months: [
        {
          month: '2026-07-01',
          to_be_budgeted: 10000,
          deleted: false,
          categories: [
            ynabCategory('c1', 'Rent', {
              budgeted: 500000,
              activity: -500000,
              balance: 0,
            }),
          ],
        },
      ],
    });
    const found: ImportedNumbers = {
      accounts: [{ name: 'LCL', balance: 123456 }],
      months: [
        {
          month: '2026-07',
          toBudget: 1000,
          categories: [
            { name: 'Rent', budgeted: 50000, spent: -50000, balance: 0 },
          ],
        },
      ],
    };

    const check = compareImport(data, found);

    expect(check.accounts).toEqual({ total: 1, matching: 1, differing: [] });
    expect(check.categoryMonths).toEqual({
      total: 1,
      matching: 1,
      differing: [],
    });
    expect(check.unassigned).toEqual({
      total: 1,
      matching: 1,
      differing: [],
      matchesFrom: null,
    });
  });

  it('lists months whose Unassigned differs and where matching resumes', () => {
    const month = (date: string, tbb: number) => ({
      month: date,
      to_be_budgeted: tbb,
      deleted: false,
      categories: [],
    });
    const data = exportOf({
      months: [
        month('2026-06-01', 5300),
        month('2026-05-01', 0),
        month('2026-07-01', 0),
      ],
    });
    const found: ImportedNumbers = {
      accounts: [],
      months: [
        { month: '2026-05', toBudget: -33333, categories: [] },
        { month: '2026-06', toBudget: -16613, categories: [] },
        { month: '2026-07', toBudget: 0, categories: [] },
      ],
    };

    const { unassigned } = compareImport(data, found);

    expect(unassigned.total).toBe(3);
    expect(unassigned.matching).toBe(1);
    expect(unassigned.differing).toEqual([
      { month: '2026-05', expected: 0, actual: -33333 },
      { month: '2026-06', expected: 530, actual: -16613 },
    ]);
    expect(unassigned.matchesFrom).toBe('2026-07');
  });

  it('does not claim later months match when the newest month differs', () => {
    const data = exportOf({
      months: [
        {
          month: '2026-07-01',
          to_be_budgeted: 0,
          deleted: false,
          categories: [],
        },
      ],
    });
    const found: ImportedNumbers = {
      accounts: [],
      months: [{ month: '2026-07', toBudget: 100, categories: [] }],
    };

    expect(compareImport(data, found).unassigned.matchesFrom).toBeNull();
  });

  it('flags a wrong balance, a missing account and the first wrong figure', () => {
    const data = exportOf({
      category_groups: groups,
      accounts: [
        { name: 'LCL', balance: 100000, deleted: false },
        { name: 'Revolut', balance: 5000, deleted: false },
        { name: 'Old', balance: 999, deleted: true },
      ],
      months: [
        {
          month: '2026-07-01',
          to_be_budgeted: 0,
          deleted: false,
          categories: [
            ynabCategory('c1', 'Rent', {
              budgeted: 1000,
              activity: -2000,
              balance: -1000,
            }),
          ],
        },
      ],
      categories: [{ id: 'c1', name: 'Rent', deleted: false }],
    });
    const found: ImportedNumbers = {
      accounts: [{ name: 'LCL', balance: 9000 }],
      months: [
        {
          month: '2026-07',
          toBudget: 0,
          categories: [
            { name: 'Rent', budgeted: 100, spent: -150, balance: -50 },
          ],
        },
      ],
    };

    const check = compareImport(data, found);

    expect(check.accounts.total).toBe(2);
    expect(check.accounts.differing).toEqual([
      { name: 'LCL', expected: 10000, actual: 9000 },
      { name: 'Revolut', expected: 500, actual: null },
    ]);
    expect(check.categoryMonths.differing).toEqual([
      {
        month: '2026-07',
        name: 'Rent',
        field: 'spent',
        expected: -200,
        actual: -150,
      },
    ]);
  });

  it('skips card payment categories, duplicate names and months it cannot find', () => {
    const data = exportOf({
      category_groups: groups,
      categories: [
        { id: 'c1', name: 'Fun', deleted: false },
        { id: 'c2', name: 'Fun', deleted: false },
        { id: 'c3', name: 'CLIC', deleted: false },
      ],
      months: [
        {
          month: '2026-07-01',
          to_be_budgeted: 0,
          deleted: false,
          categories: [
            ynabCategory('c1', 'Fun', { budgeted: 1, activity: 1, balance: 1 }),
            ynabCategory('c2', 'Fun', { budgeted: 1, activity: 1, balance: 1 }),
            ynabCategory(
              'c3',
              'CLIC',
              { budgeted: 5, activity: 5, balance: 5 },
              'cc',
            ),
          ],
        },
        {
          month: '2030-01-01',
          to_be_budgeted: 7,
          deleted: false,
          categories: [],
        },
      ],
    });
    const found: ImportedNumbers = {
      accounts: [],
      months: [
        {
          month: '2026-07',
          toBudget: 0,
          categories: [
            { name: 'Fun', budgeted: 0, spent: 0, balance: 0 },
            { name: 'CLIC', budgeted: 0, spent: 0, balance: 0 },
          ],
        },
      ],
    };

    const check = compareImport(data, found);

    expect(check.categoryMonths.total).toBe(0);
    expect(check.unassigned.total).toBe(1);
  });
});
