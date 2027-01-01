import { addMonths, format } from 'date-fns';

import {
  budgetAmountSql,
  holdsOtherCurrency,
  inBudgetCurrency,
} from '#server/budget/guapwise-exchange';
import * as db from '#server/db';
import * as monthUtils from '#shared/months';
import type {
  ForecastResult,
  ForecastTransaction,
} from '#types/models/forecast';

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
  /** The account it moves, and the schedule it comes from (if any). */
  accountId?: string;
  scheduleId?: string;
  isTransfer?: boolean;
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

/** Balances and amounts in the budget's currency, at today's rate. */
function inOneCurrency(points: ForecastResult['dataPoints']) {
  const day = today();
  return points.map(point => {
    if (!holdsOtherCurrency(point.accountId)) return point;
    const convert = (amount: number) =>
      inBudgetCurrency(point.accountId, amount, day);
    return {
      ...point,
      balance: convert(point.balance),
      recordedAmount: convert(point.recordedAmount ?? 0),
      transactions: point.transactions.map(move => ({
        ...move,
        amount: convert(move.amount),
      })),
    };
  });
}

const daysApart = (a: string, b: string) =>
  Math.abs(monthUtils.differenceInCalendarDays(a, b));

/**
 * The scheduled inflows that are already in the forecast as expected money.
 * Each is the occurrence it was added from, or the one closest to it when the
 * schedule changed since. A pay that has come meanwhile matches none: the
 * next one is still to come.
 */
function expectedElsewhere(
  points: ForecastResult['dataPoints'],
): Set<ForecastTransaction> {
  const found = new Set<ForecastTransaction>();
  for (const link of getScheduleLinks()) {
    const occurrences = points
      .flatMap(point =>
        point.transactions
          .filter(
            move =>
              move.scheduleId === link.scheduleId &&
              move.amount > 0 &&
              !move.isTransfer,
          )
          .map(move => ({ move, date: move.occurrenceDate ?? point.date })),
      )
      .sort((a, b) => a.date.localeCompare(b.date));
    // Closer to this occurrence than to the one before or after it
    const reach =
      occurrences.length > 1
        ? daysApart(occurrences[0].date, occurrences[1].date) / 2
        : 15;
    const closest = occurrences
      .filter(({ move }) => !found.has(move))
      .sort(
        (a, b) => daysApart(a.date, link.date) - daysApart(b.date, link.date),
      )[0];
    if (closest && daysApart(closest.date, link.date) < reach) {
      found.add(closest.move);
    }
  }
  return found;
}

/**
 * Each on-budget account's balance, day by day, for the next few months:
 * what is recorded, the scheduled bills and Pay in N instalments (one that is
 * late counts today), and the money expected in a forecast. It builds on Actual's balance forecast.
 */
export async function getOutlook(
  { months = 6, accountIds }: { months?: number; accountIds?: string[] },
  generate: Generate,
): Promise<Outlook> {
  const { start, end } = lookAhead(months);
  const accounts = await openOnBudgetAccounts(accountIds);
  if (accounts.length === 0) {
    return { startDate: start, endDate: end, accounts: [], rows: [] };
  }

  const result = await generate({
    accountIds: accounts.map(account => account.id),
    startDate: start,
    endDate: end,
    includeLate: true,
  });

  // A scheduled inflow that was added as expected money is counted there:
  // leave that occurrence out here, and the balances that follow it.
  const points = inOneCurrency(result.dataPoints).sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const skipped = expectedElsewhere(points);
  const adjustments: Array<{
    accountId: string;
    date: string;
    amount: number;
  }> = [];
  for (const point of points) {
    for (const move of point.transactions) {
      if (skipped.has(move)) {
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
  let previous: Record<string, number> = {};
  const dates = [...new Set(points.map(point => point.date))];
  for (const date of dates) {
    const balances: Record<string, number> = { ...previous };
    const moves: OutlookMove[] = [];
    for (const point of points.filter(other => other.date === date)) {
      const account = outlookAccounts.get(point.accountId);
      if (!account) {
        continue;
      }
      const balance = adjustedBalance(point.accountId, date, point.balance);
      balances[point.accountId] = balance;
      if (date === dates[0]) {
        account.balance = balance;
      }
      if (balance < account.lowest.balance) {
        account.lowest = { date, balance };
      }
      if (balance < 0 && account.firstBelowZero == null) {
        account.firstBelowZero = date;
      }
      for (const move of point.transactions) {
        if (skipped.has(move) || (move.isTransfer && move.amount === 0)) {
          continue;
        }
        moves.push({
          name: move.scheduleName || move.payee || '',
          amount: move.amount,
          accountId: point.accountId,
          scheduleId: move.scheduleId || undefined,
          isTransfer: move.isTransfer || undefined,
        });
      }
      if (point.recordedAmount) {
        moves.push({
          name: null,
          amount: point.recordedAmount,
          accountId: point.accountId,
        });
      }
    }
    // A bill and money coming in can cancel out: still a day to show
    const changed =
      date === dates[0] ||
      date === dates[dates.length - 1] ||
      moves.length > 0 ||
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
  };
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
      includeLate: true,
    });
    const seen = new Set<string>();
    const points = inOneCurrency(result.dataPoints).sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    // Occurrences already added as expected money are not offered again
    const added = expectedElsewhere(points);
    for (const point of points) {
      for (const move of point.transactions) {
        if (
          move.amount <= 0 ||
          move.isTransfer ||
          move.isAccountless ||
          seen.has(move.scheduleId) ||
          added.has(move)
        ) {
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

async function typicalIncome(): Promise<IncomeSuggestions['typical']> {
  const month = today().slice(0, 7);
  const first = monthUtils.subMonths(month, FULL_MONTHS);
  const expectedAccount = getExpectedAccountId();

  const earliest = await db.first<{ date: number | null }>(
    `SELECT MIN(t.date) AS date FROM transactions t
     WHERE t.tombstone = 0 AND t.date > 0`,
  );
  const firstHistoryMonth = earliest?.date
    ? db.fromDateRepr(earliest.date).slice(0, 7)
    : null;
  if (!firstHistoryMonth) {
    return null;
  }
  const monthsWithHistory = monthUtils
    .rangeInclusive(first, monthUtils.subMonths(month, 1))
    .filter(candidate => candidate >= firstHistoryMonth);
  if (monthsWithHistory.length === 0) {
    return null;
  }

  const rows = await db.all<{ amount: number; acct: string }>(
    `SELECT ${budgetAmountSql('t.amount', 't.acct', 't.date')} AS amount, t.acct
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
