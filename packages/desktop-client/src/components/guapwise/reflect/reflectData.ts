import * as monthUtils from '@actual-app/core/shared/months';

export type ReflectTab =
  | 'breakdown'
  | 'trends'
  | 'net-worth'
  | 'income-expense'
  | 'age-of-money';

export const REFLECT_TABS: ReflectTab[] = [
  'breakdown',
  'trends',
  'net-worth',
  'income-expense',
  'age-of-money',
];

export function isReflectTab(value: string | null): value is ReflectTab {
  return value != null && (REFLECT_TABS as string[]).includes(value);
}

export type ReflectRange =
  | 'this-month'
  | 'last-month'
  | 'latest-3'
  | 'latest-6'
  | 'latest-12'
  | 'this-year'
  | 'last-year'
  | 'all';

export const REFLECT_RANGES: ReflectRange[] = [
  'this-month',
  'last-month',
  'latest-3',
  'latest-6',
  'latest-12',
  'this-year',
  'last-year',
  'all',
];

/** First and last month (YYYY-MM) of a date range preset. */
export function rangeMonths(
  range: ReflectRange,
  currentMonth: string,
  earliestMonth: string,
): { start: string; end: string } {
  const year = currentMonth.slice(0, 4);
  switch (range) {
    case 'this-month':
      return { start: currentMonth, end: currentMonth };
    case 'last-month': {
      const last = monthUtils.subMonths(currentMonth, 1);
      return { start: last, end: last };
    }
    case 'latest-3':
      return {
        start: monthUtils.subMonths(currentMonth, 2),
        end: currentMonth,
      };
    case 'latest-6':
      return {
        start: monthUtils.subMonths(currentMonth, 5),
        end: currentMonth,
      };
    case 'latest-12':
      return {
        start: monthUtils.subMonths(currentMonth, 11),
        end: currentMonth,
      };
    case 'this-year':
      return { start: `${year}-01`, end: currentMonth };
    case 'last-year': {
      const lastYear = String(Number(year) - 1);
      return { start: `${lastYear}-01`, end: `${lastYear}-12` };
    }
    case 'all':
    default:
      return {
        start: earliestMonth < currentMonth ? earliestMonth : currentMonth,
        end: currentMonth,
      };
  }
}

/** One row of "sum of amounts per month and category". */
export type MonthCategoryRow = {
  month: string;
  category: string | null;
  amount: number;
};

/** One row of "sum of amounts per month and account". */
export type MonthAccountRow = {
  month: string;
  account: string;
  amount: number;
};

export type CategoryMeta = {
  id: string;
  name: string;
  group: string;
  isIncome: boolean;
};

export type GroupMeta = {
  id: string;
  name: string;
};

export type BreakdownItem = {
  id: string;
  name: string;
  total: number;
  share: number;
};

export type BreakdownGroup = BreakdownItem & {
  categories: BreakdownItem[];
};

/**
 * Spending per category group (and per category inside each group), as a
 * positive number. Refunds reduce spending; income categories are left out,
 * and anything that ends up with no net spending is dropped.
 */
export function buildBreakdown(
  rows: MonthCategoryRow[],
  categories: Map<string, CategoryMeta>,
  groups: Map<string, GroupMeta>,
): { total: number; groups: BreakdownGroup[] } {
  const byCategory = new Map<string, number>();
  for (const row of rows) {
    const meta = row.category ? categories.get(row.category) : undefined;
    if (!meta || meta.isIncome) continue;
    byCategory.set(meta.id, (byCategory.get(meta.id) ?? 0) - row.amount);
  }

  const byGroup = new Map<string, BreakdownItem[]>();
  for (const [id, spent] of byCategory) {
    if (spent <= 0) continue;
    const meta = categories.get(id);
    if (!meta) continue;
    const list = byGroup.get(meta.group) ?? [];
    list.push({ id, name: meta.name, total: spent, share: 0 });
    byGroup.set(meta.group, list);
  }

  let total = 0;
  const result: BreakdownGroup[] = [];
  for (const [groupId, list] of byGroup) {
    const groupTotal = list.reduce((sum, item) => sum + item.total, 0);
    total += groupTotal;
    list.sort((a, b) => b.total - a.total);
    result.push({
      id: groupId,
      name: groups.get(groupId)?.name ?? '',
      total: groupTotal,
      share: 0,
      categories: list.map(item => ({
        ...item,
        share: groupTotal ? item.total / groupTotal : 0,
      })),
    });
  }
  result.sort((a, b) => b.total - a.total);
  for (const group of result) {
    group.share = total ? group.total / total : 0;
  }
  return { total, groups: result };
}

export type MonthTotals = {
  month: string;
  income: number;
  expense: number;
  net: number;
};

/**
 * Income and spending per month. Income is money in income categories;
 * spending is the net outflow of every other category (so refunds count
 * against it). Months with no activity are still listed, as zeros.
 */
export function buildMonthTotals(
  rows: MonthCategoryRow[],
  categories: Map<string, CategoryMeta>,
  months: string[],
): MonthTotals[] {
  const totals = new Map<string, MonthTotals>(
    months.map(month => [month, { month, income: 0, expense: 0, net: 0 }]),
  );
  for (const row of rows) {
    const entry = totals.get(row.month);
    const meta = row.category ? categories.get(row.category) : undefined;
    if (!entry || !meta) continue;
    if (meta.isIncome) {
      entry.income += row.amount;
    } else {
      entry.expense -= row.amount;
    }
  }
  return months.map(month => {
    const entry = totals.get(month) as MonthTotals;
    return { ...entry, net: entry.income - entry.expense };
  });
}

export type NetWorthPoint = {
  month: string;
  assets: number;
  debts: number;
  netWorth: number;
};

/**
 * Net worth at the end of each month. Each account's running balance counts
 * as an asset when it is positive and as a debt when it is negative.
 * `rows` must hold every month from the very first transaction, so the
 * running balances start from zero.
 */
export function buildNetWorth(
  rows: MonthAccountRow[],
  months: string[],
): NetWorthPoint[] {
  if (months.length === 0) return [];
  const sorted = [...rows].sort((a, b) => a.month.localeCompare(b.month));
  const balances = new Map<string, number>();
  const points: NetWorthPoint[] = [];
  let index = 0;

  for (const month of months) {
    while (index < sorted.length && sorted[index].month <= month) {
      const row = sorted[index];
      balances.set(row.account, (balances.get(row.account) ?? 0) + row.amount);
      index++;
    }
    let assets = 0;
    let debts = 0;
    for (const balance of balances.values()) {
      if (balance >= 0) assets += balance;
      else debts += balance;
    }
    points.push({ month, assets, debts, netWorth: assets + debts });
  }
  return points;
}

export function average(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);
}
