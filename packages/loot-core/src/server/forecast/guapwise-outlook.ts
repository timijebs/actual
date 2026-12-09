import { addMonths, format } from 'date-fns';

import * as db from '#server/db';
import * as monthUtils from '#shared/months';
import type { ForecastResult } from '#types/models/forecast';

import type { ForecastRequestParams } from './app';
import { getExpectedAccountId, getScheduleLinks } from './guapwise-forecast';

type Generate = (params: ForecastRequestParams) => Promise<ForecastResult>;

export type OutlookAccount = {
  id: string;
  name: string;
  /** Balance on the first day. */
  balance: number;
  /** Where it is lowest in the period, the earliest day if it ties. */
  lowest: { date: string; balance: number };
  /** The first day it is below zero, if it ever is. */
  firstBelowZero: string | null;
};

export type OutlookMove = {
  /** Null: money already recorded in the account (not a schedule). */
  name: string | null;
  amount: number;
};

/** One day on which something changes, with every account's balance. */
export type OutlookRow = {
  date: string;
  balances: Record<string, number>;
  moves: OutlookMove[];
};

export type Outlook = {
  startDate: string;
  endDate: string;
  accounts: OutlookAccount[];
  rows: OutlookRow[];
  /**
   * Everyday spending that is already taken off the balances: the average of
   * the last full months (bills that have a schedule left out). Null when it
   * was not asked for or there is no history to average.
   */
  everyday: { perMonth: number; months: number } | null;
};

export type IncomeSuggestions = {
  /** Scheduled inflows coming up, the next one of each. */
  scheduled: Array<{
    scheduleId: string;
    name: string;
    amount: number;
    date: string;
    accountName: string;
  }>;
  /** The average income of the last full months, if there is history. */
  typical: { amount: number; months: number } | null;
};

/** Today, read the same way Actual's balance forecast reads it. */
function today() {
  return format(new Date(), 'yyyy-MM-dd');
}

function lookAhead(months: number) {
  const start = today();
  const end = format(
    addMonths(monthUtils.parseDate(start), months),
    'yyyy-MM-dd',
  );
  return { start, end };
}

async function openOnBudgetAccounts(accountIds?: string[]) {
  const accounts = await db.getAccounts();
  return accounts.filter(
    account =>
      account.offbudget === 0 &&
      account.closed === 0 &&
      (!accountIds || accountIds.includes(account.id)),
  );
}

/**
 * Each on-budget account's balance, day by day, for the next few months:
 * what is recorded, the scheduled bills and Pay in N instalments, and the
 * money expected in a forecast. It builds on Actual's balance forecast.
 */
export async function getOutlook(
  {
    months = 6,
    accountIds,
    everyday = false,
  }: { months?: number; accountIds?: string[]; everyday?: boolean },
  generate: Generate,
): Promise<Outlook> {
  const { start, end } = lookAhead(months);
  const accounts = await openOnBudgetAccounts(accountIds);
  if (accounts.length === 0) {
    return {
      startDate: start,
      endDate: end,
      accounts: [],
      rows: [],
      everyday: null,
    };
  }
  const spending = everyday
    ? await everydaySpending(accounts.map(account => account.id))
    : null;

  const result = await generate({
    accountIds: accounts.map(account => account.id),
    startDate: start,
    endDate: end,
  });

  // A scheduled inflow that was added as expected money is counted there:
  // leave its next occurrence out here, and the balances that follow it.
  const toSkip = new Map<string, number>();
  for (const scheduleId of getScheduleLinks()) {
    toSkip.set(scheduleId, (toSkip.get(scheduleId) ?? 0) + 1);
  }
  const adjustments: Array<{
    accountId: string;
    date: string;
    amount: number;
  }> = [];
  const points = [...result.dataPoints].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  for (const point of points) {
    for (const move of point.transactions) {
      const left = toSkip.get(move.scheduleId) ?? 0;
      if (left > 0 && move.amount > 0 && !move.isTransfer) {
        toSkip.set(move.scheduleId, left - 1);
        adjustments.push({
          accountId: point.accountId,
          date: point.date,
          amount: move.amount,
        });
      }
    }
  }
  const adjustedBalance = (accountId: string, date: string, balance: number) =>
    adjustments.reduce(
      (sum, adjustment) =>
        adjustment.accountId === accountId && adjustment.date <= date
          ? sum - adjustment.amount
          : sum,
      balance,
    );

  const outlookAccounts = new Map<string, OutlookAccount>();
  for (const account of accounts) {
    outlookAccounts.set(account.id, {
      id: account.id,
      name: account.name,
      balance: 0,
      lowest: { date: start, balance: Infinity },
      firstBelowZero: null,
    });
  }

  const rows: OutlookRow[] = [];
  // What the accounts hold before everyday spending is taken off
  const carried: Record<string, number> = {};
  let previous: Record<string, number> = {};
  const pointDates = [...new Set(points.map(point => point.date))];
  // With everyday spending the balances change every day, so every day counts
  const dates = spending
    ? daysBetween(pointDates[0] ?? start, end)
    : pointDates;
  const first = dates[0];
  const last = dates[dates.length - 1];
  const firstDay = monthUtils.parseDate(first);
  for (const date of dates) {
    const moves: OutlookMove[] = [];
    for (const point of points.filter(other => other.date === date)) {
      if (!outlookAccounts.has(point.accountId)) {
        continue;
      }
      carried[point.accountId] = adjustedBalance(
        point.accountId,
        date,
        point.balance,
      );
      for (const move of point.transactions) {
        if (move.isTransfer && move.amount === 0) {
          continue;
        }
        moves.push({
          name: move.scheduleName || move.payee || '',
          amount: move.amount,
        });
      }
      if (point.recordedAmount) {
        moves.push({ name: null, amount: point.recordedAmount });
      }
    }
    const daysIn = Math.round(
      (monthUtils.parseDate(date).getTime() - firstDay.getTime()) / 86_400_000,
    );
    const balances: Record<string, number> = {};
    for (const [accountId, balance] of Object.entries(carried)) {
      const spent = spending?.perDay[accountId] ?? 0;
      balances[accountId] = balance - Math.round(spent * daysIn);
    }
    for (const [accountId, balance] of Object.entries(balances)) {
      const account = outlookAccounts.get(accountId)!;
      if (date === first) {
        account.balance = balance;
      }
      if (balance < account.lowest.balance) {
        account.lowest = { date, balance };
      }
      if (balance < 0 && account.firstBelowZero == null) {
        account.firstBelowZero = date;
      }
    }
    const changed =
      date === first ||
      date === last ||
      Object.keys(balances).some(id => balances[id] !== previous[id]);
    if (changed) {
      rows.push({ date, balances, moves });
    }
    previous = balances;
  }

  for (const account of outlookAccounts.values()) {
    if (account.lowest.balance === Infinity) {
      account.lowest = { date: start, balance: account.balance };
    }
  }

  return {
    startDate: start,
    endDate: end,
    accounts: [...outlookAccounts.values()],
    rows,
    everyday: spending
      ? { perMonth: spending.perMonth, months: spending.months }
      : null,
  };
}

function daysBetween(from: string, to: string) {
  const days: string[] = [];
  const cursor = monthUtils.parseDate(from);
  const stop = monthUtils.parseDate(to);
  while (cursor <= stop) {
    days.push(format(cursor, 'yyyy-MM-dd'));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

/**
 * Ideas for the Expected money card: the next scheduled inflows, and the
 * average income of the last three full months.
 */
export async function getIncomeSuggestions(
  generate: Generate,
): Promise<IncomeSuggestions> {
  const { start, end } = lookAhead(4);
  const accounts = await openOnBudgetAccounts();
  const names = new Map(accounts.map(account => [account.id, account.name]));

  const scheduled: IncomeSuggestions['scheduled'] = [];
  if (accounts.length > 0) {
    const result = await generate({
      accountIds: accounts.map(account => account.id),
      startDate: start,
      endDate: end,
    });
    const seen = new Set<string>();
    // Occurrences already added as expected money are not offered again
    const added = new Map<string, number>();
    for (const scheduleId of getScheduleLinks()) {
      added.set(scheduleId, (added.get(scheduleId) ?? 0) + 1);
    }
    const points = [...result.dataPoints].sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    for (const point of points) {
      for (const move of point.transactions) {
        if (
          move.amount <= 0 ||
          move.isTransfer ||
          move.isAccountless ||
          seen.has(move.scheduleId)
        ) {
          continue;
        }
        const left = added.get(move.scheduleId) ?? 0;
        if (left > 0) {
          added.set(move.scheduleId, left - 1);
          continue;
        }
        seen.add(move.scheduleId);
        scheduled.push({
          scheduleId: move.scheduleId,
          name: move.scheduleName || move.payee || '',
          amount: move.amount,
          date: point.date,
          accountName: names.get(point.accountId) ?? '',
        });
      }
    }
  }

  return { scheduled: scheduled.slice(0, 6), typical: await typicalIncome() };
}

const FULL_MONTHS = 3;
const DAYS_IN_A_MONTH = 30.4375;

/** The last full months that have history, up to three. */
async function lastFullMonths(): Promise<string[]> {
  const month = today().slice(0, 7);
  const first = monthUtils.subMonths(month, FULL_MONTHS);
  const earliest = await db.first<{ date: number | null }>(
    `SELECT MIN(t.date) AS date FROM transactions t
     WHERE t.tombstone = 0 AND t.date > 0`,
  );
  const firstHistoryMonth = earliest?.date
    ? db.fromDateRepr(earliest.date).slice(0, 7)
    : null;
  if (!firstHistoryMonth) {
    return [];
  }
  return monthUtils
    .rangeInclusive(first, monthUtils.subMonths(month, 1))
    .filter(candidate => candidate >= firstHistoryMonth);
}

/** The payees that scheduled bills are matched on. */
async function scheduledPayees(): Promise<Set<string>> {
  const rules = await db.all<{ conditions: string | null }>(
    `SELECT r.conditions FROM schedules s
     JOIN rules r ON r.id = s.rule
     WHERE s.tombstone = 0 AND r.tombstone = 0 AND s.completed = 0`,
  );
  const payees = new Set<string>();
  for (const { conditions } of rules) {
    try {
      for (const condition of JSON.parse(conditions ?? '[]') as Array<{
        field?: string;
        value?: unknown;
      }>) {
        // Rules are stored with the database's name for the payee
        if (
          (condition.field === 'description' || condition.field === 'payee') &&
          typeof condition.value === 'string'
        ) {
          payees.add(condition.value);
        }
      }
    } catch {
      // A rule that cannot be read leaves its payee in the average
    }
  }
  return payees;
}

/**
 * What the person spends in a typical month outside their scheduled bills:
 * the average of the last full months, refunds taken off. Transfers, bills
 * with a schedule (or a scheduled payee), split parents and income are left
 * out.
 */
async function everydaySpending(accountIds: string[]): Promise<{
  perMonth: number;
  perDay: Record<string, number>;
  months: number;
} | null> {
  const months = await lastFullMonths();
  if (months.length === 0) {
    return null;
  }
  const expectedAccount = getExpectedAccountId();
  const skipPayees = await scheduledPayees();
  // Spending is what the categories' activity says: money leaving, less
  // refunds and paybacks that come back into a spending category.
  const rows = await db.all<{ acct: string; amount: number; payee: string }>(
    `SELECT t.acct, t.amount, t.description AS payee
     FROM transactions t
     JOIN accounts a ON a.id = t.acct
     LEFT JOIN categories c ON c.id = t.category
     LEFT JOIN payees p ON p.id = t.description
     WHERE t.tombstone = 0 AND a.offbudget = 0
       AND t.isParent = 0 AND t.schedule IS NULL
       AND p.transfer_acct IS NULL
       AND ((t.amount < 0 AND (c.id IS NULL OR c.is_income = 0))
         OR (t.amount > 0 AND c.is_income = 0))
       AND t.date >= ? AND t.date <= ?`,
    [
      db.toDateRepr(months[0] + '-01'),
      db.toDateRepr(monthUtils.lastDayOfMonth(months[months.length - 1])),
    ],
  );
  const leaving: Record<string, number> = {};
  let spent = 0;
  let net = 0;
  for (const row of rows) {
    if (
      row.acct === expectedAccount ||
      !accountIds.includes(row.acct) ||
      (row.payee && skipPayees.has(row.payee))
    ) {
      continue;
    }
    net += -row.amount;
    if (row.amount < 0) {
      leaving[row.acct] = (leaving[row.acct] ?? 0) - row.amount;
      spent += -row.amount;
    }
  }
  if (net <= 0 || spent <= 0) {
    return null;
  }
  // The net amount, shared out by where the money actually leaves from
  const perDay: Record<string, number> = {};
  for (const [account, amount] of Object.entries(leaving)) {
    perDay[account] =
      (net * (amount / spent)) / months.length / DAYS_IN_A_MONTH;
  }
  return {
    perMonth: Math.round(net / months.length),
    perDay,
    months: months.length,
  };
}

async function typicalIncome(): Promise<IncomeSuggestions['typical']> {
  const expectedAccount = getExpectedAccountId();
  const monthsWithHistory = await lastFullMonths();
  if (monthsWithHistory.length === 0) {
    return null;
  }

  const rows = await db.all<{ amount: number; acct: string }>(
    `SELECT t.amount, t.acct
     FROM transactions t
     JOIN categories c ON c.id = t.category
     JOIN accounts a ON a.id = t.acct
     WHERE t.tombstone = 0 AND c.is_income = 1 AND c.name != 'Starting Balances'
       AND a.offbudget = 0 AND t.amount > 0
       AND t.date >= ? AND t.date <= ?`,
    [
      db.toDateRepr(monthsWithHistory[0] + '-01'),
      db.toDateRepr(
        monthUtils.lastDayOfMonth(
          monthsWithHistory[monthsWithHistory.length - 1],
        ),
      ),
    ],
  );
  const total = rows
    .filter(row => row.acct !== expectedAccount)
    .reduce((sum, row) => sum + row.amount, 0);
  if (total <= 0) {
    return null;
  }
  return {
    amount: Math.round(total / monthsWithHistory.length),
    months: monthsWithHistory.length,
  };
}
