import * as monthUtils from '@actual-app/core/shared/months';

export type ReflectTab =
  | 'breakdown'
  | 'trends'
  | 'net-worth'
  | 'income-expense'
  | 'age-of-money'
  | 'outlook';

export const REFLECT_TABS: ReflectTab[] = [
  'breakdown',
  'trends',
  'net-worth',
  'income-expense',
  'age-of-money',
  'outlook',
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
  // GuapWise: an account's balance in the budget's currency at the end of
  // a month, for accounts kept in another currency.
  convert: (account: string, balance: number, month: string) => number = (
    _account,
    balance,
  ) => balance,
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
    for (const [account, stored] of balances) {
      const balance = convert(account, stored, month);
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

/** Moves a date range back or forward by its own length. */
export function shiftRange(
  start: string,
  end: string,
  direction: 1 | -1,
): { start: string; end: string } {
  const length = monthUtils.rangeInclusive(start, end).length;
  return {
    start: monthUtils.addMonths(start, length * direction),
    end: monthUtils.addMonths(end, length * direction),
  };
}

/** The preset that gives exactly this range, if any. */
export function matchRange(
  start: string,
  end: string,
  currentMonth: string,
  earliestMonth: string,
): ReflectRange | null {
  for (const range of REFLECT_RANGES) {
    const months = rangeMonths(range, currentMonth, earliestMonth);
    if (months.start === start && months.end === end) return range;
  }
  return null;
}

/**
 * Categories that took in more than they spent (refunds, reimbursements),
 * which the spending charts leave out.
 */
export function buildInflowCategories(
  rows: MonthCategoryRow[],
  categories: Map<string, CategoryMeta>,
): {
  total: number;
  items: Array<{ id: string; name: string; total: number }>;
} {
  const byCategory = new Map<string, number>();
  for (const row of rows) {
    const meta = row.category ? categories.get(row.category) : undefined;
    if (!meta || meta.isIncome) continue;
    byCategory.set(meta.id, (byCategory.get(meta.id) ?? 0) + row.amount);
  }
  const items = [...byCategory]
    .filter(([, total]) => total > 0)
    .map(([id, total]) => ({
      id,
      name: categories.get(id)?.name ?? '',
      total,
    }))
    .sort((a, b) => b.total - a.total);
  return { total: items.reduce((sum, item) => sum + item.total, 0), items };
}

export type GroupMonth = {
  month: string;
  total: number;
  [groupId: string]: number | string;
};

/**
 * Spending per month, split by category group, for stacked bars. A group
 * that took in more than it spent in a month counts as zero that month.
 */
export function buildGroupMonths(
  rows: MonthCategoryRow[],
  categories: Map<string, CategoryMeta>,
  months: string[],
): { data: GroupMonth[]; groupIds: string[] } {
  const sums = new Map<string, Map<string, number>>();
  const groupTotals = new Map<string, number>();
  for (const row of rows) {
    const meta = row.category ? categories.get(row.category) : undefined;
    if (!meta || meta.isIncome) continue;
    const byGroup = sums.get(row.month) ?? new Map<string, number>();
    byGroup.set(meta.group, (byGroup.get(meta.group) ?? 0) - row.amount);
    sums.set(row.month, byGroup);
  }
  const data = months.map(month => {
    const entry: GroupMonth = { month, total: 0 };
    for (const [groupId, spent] of sums.get(month) ?? []) {
      const value = Math.max(0, spent);
      entry[groupId] = value;
      entry.total += value;
      groupTotals.set(groupId, (groupTotals.get(groupId) ?? 0) + value);
    }
    return entry;
  });
  const groupIds = [...groupTotals]
    .filter(([, total]) => total > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
  return { data, groupIds };
}

export type TableRow = {
  id: string;
  name: string;
  values: number[];
  average: number;
  total: number;
};

function makeRow(id: string, name: string, values: number[]): TableRow {
  const total = values.reduce((sum, value) => sum + value, 0);
  return { id, name, values, average: average(values), total };
}

function sumRows(id: string, name: string, rows: TableRow[], size: number) {
  const values = Array.from({ length: size }, (_, index) =>
    rows.reduce((sum, row) => sum + row.values[index], 0),
  );
  return makeRow(id, name, values);
}

export type IncomeExpenseTable = {
  income: { rows: TableRow[]; total: TableRow };
  expense: {
    groups: Array<{
      id: string;
      name: string;
      rows: TableRow[];
      total: TableRow;
    }>;
    total: TableRow;
  };
  net: TableRow;
};

/**
 * YNAB-style income and expense table: income by payee, spending by
 * category inside each group, with a column per month plus average and
 * total. Amounts keep their sign, so spending shows as negative.
 */
export function buildIncomeExpenseTable({
  payeeRows,
  categoryRows,
  categories,
  groupOrder,
  months,
  payeeName,
}: {
  payeeRows: Array<{ month: string; payee: string | null; amount: number }>;
  categoryRows: MonthCategoryRow[];
  categories: Map<string, CategoryMeta>;
  /** Expense groups in display order, each with its categories in order. */
  groupOrder: Array<{ id: string; name: string; categoryIds: string[] }>;
  months: string[];
  payeeName: (id: string | null) => string;
}): IncomeExpenseTable {
  const index = new Map(months.map((month, i) => [month, i]));
  const size = months.length;

  const byPayee = new Map<string, number[]>();
  for (const row of payeeRows) {
    const i = index.get(row.month);
    if (i == null) continue;
    const key = row.payee ?? '';
    const values = byPayee.get(key) ?? new Array<number>(size).fill(0);
    values[i] += row.amount;
    byPayee.set(key, values);
  }
  const incomeRows = [...byPayee]
    .map(([payee, values]) => makeRow(payee, payeeName(payee || null), values))
    .filter(row => row.values.some(value => value !== 0))
    .sort((a, b) => a.name.localeCompare(b.name));
  const incomeTotal = sumRows('income', '', incomeRows, size);

  const byCategory = new Map<string, number[]>();
  for (const row of categoryRows) {
    const i = index.get(row.month);
    const meta = row.category ? categories.get(row.category) : undefined;
    if (i == null || !meta || meta.isIncome) continue;
    const values = byCategory.get(meta.id) ?? new Array<number>(size).fill(0);
    values[i] += row.amount;
    byCategory.set(meta.id, values);
  }
  const groups = groupOrder
    .map(group => {
      const rows = group.categoryIds
        .filter(id => byCategory.has(id))
        .map(id =>
          makeRow(
            id,
            categories.get(id)?.name ?? '',
            byCategory.get(id) as number[],
          ),
        )
        .filter(row => row.values.some(value => value !== 0));
      return {
        id: group.id,
        name: group.name,
        rows,
        total: sumRows(group.id, group.name, rows, size),
      };
    })
    .filter(group => group.rows.length > 0);
  const expenseTotal = sumRows(
    'expense',
    '',
    groups.map(group => group.total),
    size,
  );

  return {
    income: { rows: incomeRows, total: incomeTotal },
    expense: { groups, total: expenseTotal },
    net: sumRows('net', '', [incomeTotal, expenseTotal], size),
  };
}
