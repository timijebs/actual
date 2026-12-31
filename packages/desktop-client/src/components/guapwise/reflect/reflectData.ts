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

/**
 * The date range Insights shows, shared by every tab. A preset follows the
 * calendar ("latest 6 months" moves on with time); a custom range stays.
 */
export type RangeChoice =
  | { preset: ReflectRange }
  | { start: string; end: string };

export const DEFAULT_RANGE: RangeChoice = { preset: 'latest-6' };

const MONTH = /^\d{4}-\d{2}$/;

/** Reads a saved range, falling back to the latest 6 months. */
export function readRangeChoice(value: string | null): RangeChoice {
  if (!value) return DEFAULT_RANGE;
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === 'object') {
      const choice = parsed as Record<string, unknown>;
      if (
        typeof choice.preset === 'string' &&
        (REFLECT_RANGES as string[]).includes(choice.preset)
      ) {
        return { preset: choice.preset as ReflectRange };
      }
      if (
        typeof choice.start === 'string' &&
        typeof choice.end === 'string' &&
        MONTH.test(choice.start) &&
        MONTH.test(choice.end)
      ) {
        return choice.start <= choice.end
          ? { start: choice.start, end: choice.end }
          : { start: choice.end, end: choice.start };
      }
    }
  } catch {
    // An unreadable choice just falls back
  }
  return DEFAULT_RANGE;
}

/** The months a range choice covers today, never past this month. */
export function resolveRange(
  choice: RangeChoice,
  currentMonth: string,
  earliestMonth: string,
): { start: string; end: string } {
  if ('preset' in choice) {
    return rangeMonths(choice.preset, currentMonth, earliestMonth);
  }
  const end = choice.end > currentMonth ? currentMonth : choice.end;
  const start = choice.start > end ? end : choice.start;
  return { start, end };
}

/**
 * Steps a range back or forward by its own length. A range that runs past
 * this month keeps its whole length, so going forward and back again ends
 * where it began.
 */
export function stepRange(
  choice: RangeChoice,
  direction: 1 | -1,
  currentMonth: string,
  earliestMonth: string,
): RangeChoice {
  const { start, end } =
    'preset' in choice
      ? rangeMonths(choice.preset, currentMonth, earliestMonth)
      : choice;
  const next = shiftRange(start, end, direction);
  const preset = matchRange(next.start, next.end, currentMonth, earliestMonth);
  return preset ? { preset } : next;
}

/**
 * The part of a range the budget existed in. "Latest 6 months" in a budget of
 * 2 months would otherwise divide every average by 6.
 */
export function monthsWithData(
  { start, end }: { start: string; end: string },
  earliestMonth: string,
): { start: string; end: string } {
  return start < earliestMonth && earliestMonth <= end
    ? { start: earliestMonth, end }
    : { start, end };
}

/**
 * The months to compare a range with: the 12 before it, or fewer when the
 * budget's history is shorter. Empty when the range starts at the beginning.
 */
export function baselineMonths(start: string, earliestMonth: string): string[] {
  const last = monthUtils.subMonths(start, 1);
  let first = monthUtils.subMonths(start, 12);
  if (first < earliestMonth) first = earliestMonth;
  return first > last ? [] : monthUtils.rangeInclusive(first, last);
}

export type CategoryAverage = {
  id: string;
  name: string;
  /** Money out and money in, both positive, integer cents. */
  out: number;
  in: number;
  /** Net spending: out minus in. */
  spent: number;
  /** Per month in the range: net spending, or money out (In and out). */
  perMonth: number;
  /**
   * The same per month in the months before, counted from the category's
   * first month there; null with less than 2 months to go by.
   */
  usual: number | null;
  /** perMonth against usual: 0.18 is 18% more. Null if not comparable. */
  change: number | null;
};

/**
 * Each spending category's money in the range, per month on average, and
 * how that compares with the months before. `outRows` holds only money
 * out, `inRows` only money in. With `isInAndOut`, money out is compared,
 * so a refund can't hide what was spent.
 */
export function buildCategoryAverages({
  outRows,
  inRows,
  baselineOut,
  baselineIn,
  months,
  baseline,
  categories,
  isInAndOut,
}: {
  outRows: MonthCategoryRow[];
  inRows: MonthCategoryRow[];
  baselineOut: MonthCategoryRow[];
  baselineIn: MonthCategoryRow[];
  months: number;
  /** The months before the range (from `baselineMonths`). */
  baseline: string[];
  categories: Map<string, CategoryMeta>;
  isInAndOut: boolean;
}): CategoryAverage[] {
  // A category that is new, or the budget's first weeks, would make any
  // comparison huge: count from each category's first month before.
  const firstMonth = new Map<string, string>();
  for (const row of [...baselineOut, ...baselineIn]) {
    if (!row.category || row.amount === 0) continue;
    const seen = firstMonth.get(row.category);
    if (!seen || row.month < seen) firstMonth.set(row.category, row.month);
  }
  const usualMonths = (id: string) => {
    const first = firstMonth.get(id);
    return first ? baseline.filter(month => month >= first).length : 0;
  };
  const sum = (rows: MonthCategoryRow[]) => {
    const totals = new Map<string, number>();
    for (const row of rows) {
      const meta = row.category ? categories.get(row.category) : undefined;
      if (!meta || meta.isIncome) continue;
      totals.set(meta.id, (totals.get(meta.id) ?? 0) + Math.abs(row.amount));
    }
    return totals;
  };
  const outs = sum(outRows);
  const ins = sum(inRows);
  const usualOuts = sum(baselineOut);
  const usualIns = sum(baselineIn);

  const result: CategoryAverage[] = [];
  for (const id of new Set([...outs.keys(), ...ins.keys()])) {
    const out = outs.get(id) ?? 0;
    const into = ins.get(id) ?? 0;
    const spent = out - into;
    if (isInAndOut ? out === 0 && into === 0 : spent <= 0) continue;
    const value = isInAndOut ? out : spent;
    const perMonth = Math.round(value / Math.max(1, months));
    const usualValue = isInAndOut
      ? (usualOuts.get(id) ?? 0)
      : (usualOuts.get(id) ?? 0) - (usualIns.get(id) ?? 0);
    const count = usualMonths(id);
    const usual = count >= 2 ? Math.round(usualValue / count) : null;
    result.push({
      id,
      name: categories.get(id)?.name ?? '',
      out,
      in: into,
      spent,
      perMonth,
      usual,
      change: usual != null && usual > 0 ? perMonth / usual - 1 : null,
    });
  }
  return result.sort(
    (a, b) =>
      (isInAndOut ? b.out - a.out : b.spent - a.spent) ||
      a.name.localeCompare(b.name),
  );
}

/**
 * What a category usually spends a month: over the last `count` full
 * months before `month` (fewer if the budget is younger). Rows are its
 * net amounts per month.
 */
export function monthlySpendingAverage(
  rows: Array<{ month: string; amount: number }>,
  month: string,
  count: number,
  earliestMonth: string,
): number | null {
  const last = monthUtils.subMonths(month, 1);
  let first = monthUtils.subMonths(month, count);
  if (first < earliestMonth) first = earliestMonth;
  if (first > last) return null;
  const length = monthUtils.rangeInclusive(first, last).length;
  const spent = rows
    .filter(row => row.month >= first && row.month <= last)
    .reduce((total, row) => total - row.amount, 0);
  return Math.round(spent / length);
}
