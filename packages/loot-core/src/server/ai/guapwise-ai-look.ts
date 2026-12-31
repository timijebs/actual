// GuapWise: the tools a connected AI looks at the budget with. None of them
// changes anything, and none shows an account the user hid.
import { aqlQuery } from '#server/aql';
import { createAllBudgets } from '#server/budget/base';
import { getCategoryNeeds } from '#server/budget/guapwise-auto-assign';
import { getPaidScheduleIds } from '#server/budget/guapwise-scheduled-bills';
import * as db from '#server/db';
import { app as forecastApp } from '#server/forecast/app';
import {
  getPayInNPlanIds,
  listPayInNPlans,
} from '#server/schedules/guapwise-pay-in-n';
import { listRefunds } from '#server/schedules/guapwise-refunds';
import * as sheet from '#server/sheet';
import { runRules } from '#server/transactions/transaction-rules';
import { AI_MAX_ROWS } from '#shared/guapwise-ai';
import { readHoldings } from '#shared/guapwise-holdings';
import type { GwTarget } from '#shared/guapwise-targets';
import * as monthUtils from '#shared/months';
import { q } from '#shared/query';
import {
  extractScheduleConds,
  getOccurrencesBetween,
  getScheduledAmount,
  scheduleIsRecurring,
} from '#shared/schedules';
import type { ScheduleEntity } from '#types/models';

import {
  accountName,
  AiToolError,
  compact,
  findAccount,
  findCategory,
  notHidden,
  payeeName,
  readPref,
  toAmount,
  toCents,
  visibleAccounts,
} from './guapwise-ai-data';
import type { AiAccount, AiContext } from './guapwise-ai-data';

/** Transactions, with split lines, that still exist. */
const ALIVE = 'v_transactions_internal_alive';

/**
 * A budget transaction with no category that needs one: transfers only do
 * when their other side is outside the budget.
 */
const NEEDS_CATEGORY = `t.is_parent = 0 AND c.id IS NULL AND a.offbudget = 0
  AND (p.transfer_acct IS NULL OR ta.offbudget = 1)`;

const JOINS = `LEFT JOIN accounts a ON a.id = t.account
  LEFT JOIN payees p ON p.id = t.payee
  LEFT JOIN accounts ta ON ta.id = p.transfer_acct
  LEFT JOIN categories c ON c.id = t.category AND c.tombstone = 0
  LEFT JOIN category_groups g ON g.id = c.cat_group`;

export function cell(month: string, name: string): number {
  const value = sheet.getCellValue(monthUtils.sheetForMonth(month), name);
  return typeof value === 'number' ? value : 0;
}

/** Makes sure the month has a budget, and that its numbers are ready. */
export async function readyMonth(month: string) {
  const { start, end } = await createAllBudgets();
  if (month < start || month > end) {
    throw new AiToolError(`The budget runs from ${start} to ${end}.`);
  }
  await sheet.waitOnSpreadsheet();
}

/**
 * Unassigned as the Budget screen shows it: one number for the whole budget.
 * That is what the last month has left, without the overspending from this
 * month on, which only costs money once its month is over.
 */
export async function unassignedNow(): Promise<number> {
  const { end } = await createAllBudgets();
  await sheet.waitOnSpreadsheet();
  const next = monthUtils.addMonths(monthUtils.currentMonth(), 1);
  const later = next <= end ? monthUtils.rangeInclusive(next, end) : [];
  return later.reduce(
    (left, month) => left - cell(month, 'last-month-overspent'),
    cell(end, 'to-budget'),
  );
}

async function balances(): Promise<Map<string, number>> {
  const rows = await db.all<{ account: string; balance: number }>(
    `SELECT account, SUM(amount) AS balance FROM ${ALIVE}
     WHERE is_parent = 0 GROUP BY account`,
  );
  return new Map(rows.map(row => [row.account, row.balance]));
}

function accountKind(account: AiAccount, type: string | null, balance: number) {
  if (type) return type;
  if (!account.offbudget) return 'checking';
  return balance < 0 ? 'liability' : 'asset';
}

async function loanTerms(context: AiContext, accountId: string) {
  const saved = await readPref(`guapwise-loan-${accountId}`);
  if (!saved) return null;
  try {
    const loan: Record<string, unknown> = JSON.parse(saved);
    const number = (key: string) =>
      typeof loan[key] === 'number' && loan[key] > 0 ? loan[key] : null;
    const cents = (key: string) => {
      const value = number(key);
      return value == null ? null : toAmount(value);
    };
    const terms = compact({
      yearly_interest_percent: number('rate'),
      monthly_payment: cents('payment'),
      extra_each_month: cents('extra'),
      repayments_start: loan.startMonth,
      savings_kept_for_it:
        typeof loan.savingsCategoryId === 'string'
          ? context.categories.get(loan.savingsCategoryId)?.name
          : null,
    });
    return Object.keys(terms).length > 0 ? terms : null;
  } catch {
    return null;
  }
}

export async function listAccounts(context: AiContext) {
  const balanceOf = await balances();
  const accounts = [];
  for (const account of visibleAccounts(context)) {
    if (account.closed) continue;
    const balance = balanceOf.get(account.id) ?? 0;
    const { holdings, cash } = readHoldings(
      await readPref(`guapwise-holdings-${account.id}`),
    );
    accounts.push(
      compact({
        id: account.id,
        name: account.name,
        type: accountKind(
          account,
          await readPref(`guapwise-account-type-${account.id}`),
          balance,
        ),
        in_budget: account.offbudget === 0 ? true : 'no, only followed',
        balance: toAmount(balance),
        currency:
          account.currency === context.currency ? null : account.currency,
        bank_sync: account.account_sync_source ? true : null,
        last_bank_sync:
          account.last_sync && Number(account.last_sync) > 0
            ? new Date(Number(account.last_sync)).toISOString()
            : null,
        loan: await loanTerms(context, account.id),
        holdings: holdings.map(holding =>
          compact({
            name: holding.name,
            symbol: holding.symbol,
            quantity: holding.quantity,
          }),
        ),
        cash: cash
          ? { amount: toAmount(cash.amount), currency: cash.currency }
          : null,
      }),
    );
  }
  const hiddenCount = [...context.accounts.values()].filter(
    account => account.isHidden,
  ).length;
  return compact({
    currency: context.currency,
    accounts,
    note:
      hiddenCount > 0
        ? `The user hid ${hiddenCount} account(s) from you. Category amounts still include what was spent from them.`
        : null,
  });
}

/** A target in the words set_target takes. */
export function describeTarget(target: GwTarget) {
  return compact({
    amount: toAmount(target.amount),
    frequency: target.cadence === 'custom' ? 'by_date' : target.cadence,
    behaviour: target.mode === 'set-aside' ? 'set_aside' : target.mode,
    weekday: target.cadence === 'weekly' ? target.weekday : null,
    every_weeks: target.every && target.every > 1 ? target.every : null,
    day: target.cadence === 'monthly' ? target.day : null,
    due: target.due ?? target.anchor,
    repeat_months: target.repeat
      ? target.repeat.every * (target.repeat.unit === 'year' ? 12 : 1)
      : null,
    monthly_limit: target.cap ? toAmount(target.cap) : null,
  });
}

export async function getBudgetMonth(
  context: AiContext,
  { month = monthUtils.currentMonth() }: { month?: string },
) {
  await readyMonth(month);
  const needs = await getCategoryNeeds(month);
  const groups = new Map<string, unknown[]>();
  const income = [];
  let needed = 0;
  for (const category of context.categories.values()) {
    if (category.isHidden) continue;
    const activity = cell(month, `sum-amount-${category.id}`);
    if (category.isIncome) {
      income.push({
        id: category.id,
        name: category.name,
        received: toAmount(activity),
      });
      continue;
    }
    const need = needs.get(category.id);
    needed += need?.need ?? 0;
    const list = groups.get(category.group) ?? [];
    list.push({
      id: category.id,
      name: category.name,
      assigned: toAmount(cell(month, `budget-${category.id}`)),
      activity: toAmount(activity),
      available: toAmount(cell(month, `leftover-${category.id}`)),
      ...compact({
        target: need?.target ? describeTarget(need.target) : null,
        target_paused: need?.isPaused,
        still_needs: need?.need ? toAmount(need.need) : null,
        bills_to_come: need?.upcoming ? toAmount(need.upcoming) : null,
      }),
    });
    groups.set(category.group, list);
  }
  return {
    month,
    currency: context.currency,
    unassigned_now: toAmount(await unassignedNow()),
    held_for_next_month: toAmount(cell(month, 'buffered')),
    income_received: toAmount(cell(month, 'total-income')),
    total_assigned: toAmount(-cell(month, 'total-budgeted')),
    total_activity: toAmount(cell(month, 'total-spent')),
    total_still_needed: toAmount(needed),
    groups: [...groups].map(([name, categories]) => ({ name, categories })),
    income,
  };
}

type TransactionRow = {
  id: string;
  is_parent: number;
  is_child: number;
  parent_id: string | null;
  date: number;
  account: string;
  amount: number;
  payee_name: string | null;
  transfer_acct: string | null;
  category_id: string | null;
  category_name: string | null;
  notes: string | null;
  imported_payee: string | null;
  cleared: number;
  reconciled: number;
  schedule: string | null;
  needs_category: number;
};

const SELECT_ROW = `SELECT t.id, t.is_parent, t.is_child, t.parent_id, t.date,
  t.account, t.amount, p.name AS payee_name, p.transfer_acct,
  c.id AS category_id, c.name AS category_name, t.notes, t.imported_payee,
  t.cleared, t.reconciled, t.schedule, (${NEEDS_CATEGORY}) AS needs_category
  FROM ${ALIVE} t ${JOINS}`;

function describeTransaction(
  context: AiContext,
  row: TransactionRow,
  lines: TransactionRow[] = [],
): Record<string, unknown> {
  const payee = payeeName(context, {
    name: row.payee_name,
    transfer_acct: row.transfer_acct,
  });
  return compact({
    id: row.id,
    date: row.is_child ? null : db.fromDateRepr(row.date),
    account: row.is_child ? null : accountName(context, row.account),
    payee,
    amount: toAmount(row.amount),
    category: row.category_name,
    needs_category: row.needs_category === 1,
    notes: row.notes,
    bank_text:
      row.is_child || row.imported_payee === row.payee_name
        ? null
        : row.imported_payee,
    cleared: row.is_child ? null : row.cleared === 1,
    locked: row.is_child ? null : row.reconciled === 1,
    scheduled: row.is_child ? null : row.schedule != null,
    splits: lines.map(line => {
      const { payee: linePayee, ...rest } = describeTransaction(context, line);
      return linePayee === payee ? rest : { ...rest, payee: linePayee };
    }),
  });
}

/** Whole transactions by id, split lines included, in the order asked. */
export async function describeTransactions(context: AiContext, ids: string[]) {
  const rows: TransactionRow[] = [];
  for (let index = 0; index < ids.length; index += 200) {
    const part = ids.slice(index, index + 200);
    const marks = part.map(() => '?').join(', ');
    rows.push(
      ...(await db.all<TransactionRow>(
        `${SELECT_ROW} WHERE t.id IN (${marks}) OR t.parent_id IN (${marks})
         ORDER BY t.sort_order DESC, t.id`,
        [...part, ...part],
      )),
    );
  }
  return ids.flatMap(id => {
    const row = rows.find(each => each.id === id);
    return row
      ? [
          describeTransaction(
            context,
            row,
            rows.filter(each => each.parent_id === id && each.is_child),
          ),
        ]
      : [];
  });
}

export async function listTransactions(
  context: AiContext,
  args: {
    from?: string;
    to?: string;
    account?: string;
    category?: string;
    search?: string;
    needs_category?: boolean;
    min_amount?: number;
    max_amount?: number;
    limit?: number;
    offset?: number;
  },
) {
  const hidden = notHidden(context, 't.account');
  const where = [`t.is_parent = 0${hidden.sql}`];
  const params: Array<string | number> = [...hidden.params];
  const add = (sql: string, ...values: Array<string | number>) => {
    where.push(sql);
    params.push(...values);
  };
  if (args.from) add('t.date >= ?', db.toDateRepr(args.from));
  if (args.to) add('t.date <= ?', db.toDateRepr(args.to));
  if (args.account) {
    add('t.account = ?', findAccount(context, args.account).id);
  }
  if (args.category) {
    add('t.category = ?', findCategory(context, args.category).id);
  }
  if (args.needs_category) add(NEEDS_CATEGORY);
  const size = `ABS(IFNULL(parent.amount, t.amount))`;
  if (args.min_amount != null) {
    add(`${size} >= ?`, Math.abs(toCents(args.min_amount, 'min_amount')));
  }
  if (args.max_amount != null) {
    add(`${size} <= ?`, Math.abs(toCents(args.max_amount, 'max_amount')));
  }
  for (const word of (args.search ?? '').split(/\s+/).filter(Boolean)) {
    const like = `%${word.toLowerCase()}%`;
    // A hidden account's name must not be found through its transfers
    add(
      `(UNICODE_LOWER(IFNULL(p.name, '')) LIKE ?
        OR UNICODE_LOWER(IFNULL(t.notes, '')) LIKE ?
        OR UNICODE_LOWER(IFNULL(parent.notes, '')) LIKE ?
        OR UNICODE_LOWER(IFNULL(IFNULL(t.imported_payee, parent.imported_payee), '')) LIKE ?
        OR (UNICODE_LOWER(IFNULL(ta.name, '')) LIKE ?${notHidden(context, 'ta.id').sql}))`,
      like,
      like,
      like,
      like,
      like,
      ...notHidden(context, 'ta.id').params,
    );
  }
  const from = `FROM ${ALIVE} t ${JOINS}
    LEFT JOIN v_transactions_internal parent ON parent.id = t.parent_id
    WHERE ${where.join(' AND ')}`;
  const limit = Math.min(args.limit ?? 50, AI_MAX_ROWS);
  const offset = args.offset ?? 0;
  const count = await db.first<{ total: number }>(
    `SELECT COUNT(DISTINCT IFNULL(t.parent_id, t.id)) AS total ${from}`,
    params,
  );
  const ids = await db.all<{ id: string }>(
    `SELECT IFNULL(t.parent_id, t.id) AS id ${from}
     GROUP BY IFNULL(t.parent_id, t.id)
     ORDER BY MAX(t.date) DESC, MAX(t.sort_order) DESC, 1
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const total = count?.total ?? 0;
  return {
    total,
    ...compact({
      next_offset: offset + ids.length < total ? offset + ids.length : null,
    }),
    transactions: await describeTransactions(
      context,
      ids.map(row => row.id),
    ),
  };
}

export async function getSpending(
  context: AiContext,
  args: {
    from: string;
    to: string;
    by: 'category' | 'group' | 'payee' | 'month';
    category?: string;
  },
) {
  const hidden = notHidden(context, 't.account');
  const key = {
    category: `CASE WHEN c.id IS NULL THEN 'No category' ELSE c.name END`,
    group: `CASE WHEN c.id IS NULL THEN 'No category' ELSE g.name END`,
    payee: `IFNULL(p.name, 'No payee')`,
    month: `SUBSTR(t.date, 1, 4) || '-' || SUBSTR(t.date, 5, 2)`,
  }[args.by];
  // Two categories can share a name
  const groupBy = args.by === 'category' ? `IFNULL(c.id, '')` : key;
  const params: Array<string | number> = [
    db.toDateRepr(args.from),
    db.toDateRepr(args.to),
    ...hidden.params,
  ];
  let only = '';
  if (args.category) {
    only = ' AND t.category = ?';
    params.push(findCategory(context, args.category).id);
  }
  // Money sent out of the budget with a category (a loan payment) is
  // spending; other transfers only move money around.
  const rows = await db.all<{
    name: string;
    spent: number;
    received: number;
    count: number;
  }>(
    `SELECT ${key} AS name,
       SUM(CASE WHEN IFNULL(c.is_income, 0) = 0 THEN t.amount ELSE 0 END) AS spent,
       SUM(CASE WHEN c.is_income = 1 THEN t.amount ELSE 0 END) AS received,
       COUNT(*) AS count
     FROM ${ALIVE} t ${JOINS}
     WHERE t.is_parent = 0 AND a.offbudget = 0 AND t.date >= ? AND t.date <= ?
       ${hidden.sql} AND (p.transfer_acct IS NULL OR c.id IS NOT NULL)${only}
     GROUP BY ${groupBy}
     ORDER BY ${args.by === 'month' ? 'name' : 'spent'}`,
    params,
  );
  const sum = (field: 'spent' | 'received') =>
    toAmount(rows.reduce((total, row) => total + row[field], 0));
  const shown = rows.slice(0, AI_MAX_ROWS);
  return compact({
    from: args.from,
    to: args.to,
    currency: context.currency,
    total_spent: sum('spent'),
    total_income: sum('received'),
    rows: shown.map(row => ({
      name: row.name,
      ...(row.spent !== 0 || row.received === 0
        ? { spent: toAmount(row.spent) }
        : {}),
      ...(row.received !== 0 ? { income: toAmount(row.received) } : {}),
      transactions: row.count,
    })),
    not_shown: rows.length - shown.length || null,
  });
}

export async function listBills(
  context: AiContext,
  { days = 45 }: { days?: number },
) {
  const today = monthUtils.currentDay();
  const end = monthUtils.addDays(today, days);
  const accounts = new Map(
    (await db.getAccounts()).map(account => [account.id, account]),
  );
  const payees = new Map(
    (await db.getPayees()).map(payee => [
      payee.id,
      { name: payee.name, transfer_acct: payee.transfer_acct ?? null },
    ]),
  );
  const planIds = await getPayInNPlanIds();
  const { data } = await aqlQuery(
    q('schedules').filter({ completed: false }).select('*'),
  );
  const bills = [];
  const paid = await getPaidScheduleIds(data as ScheduleEntity[]);
  for (const schedule of data as ScheduleEntity[]) {
    if (planIds.has(schedule.id)) continue;
    if (context.accounts.get(schedule._account)?.isHidden) continue;
    const { date: dateCond } = extractScheduleConds(schedule._conditions);
    const dates = new Set<string>();
    if (schedule.next_date <= end && !paid.has(schedule.id)) {
      dates.add(schedule.next_date);
    }
    if (dateCond && scheduleIsRecurring(dateCond)) {
      for (const date of getOccurrencesBetween(
        dateCond,
        today,
        monthUtils.addDays(end, 1),
      )) {
        if (date > schedule.next_date) dates.add(date);
      }
    }
    for (const date of dates) {
      const amount = getScheduledAmount(schedule._amount);
      const ruled = await runRules(
        {
          id: `upcoming/${schedule.id}/${date}`,
          payee: schedule._payee,
          account: schedule._account,
          amount,
          date,
          schedule: schedule.id,
        },
        accounts,
      );
      bills.push(
        compact({
          date,
          late: date < today,
          name:
            schedule.name ||
            payeeName(context, payees.get(schedule._payee)) ||
            'Scheduled transaction',
          amount: toAmount(amount),
          account: accountName(context, schedule._account),
          category: context.categories.get(ruled?.category ?? '')?.name,
          repeats: dateCond ? scheduleIsRecurring(dateCond) : false,
        }),
      );
    }
  }
  bills.sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const plans = (await listPayInNPlans())
    .filter(({ plan }) => !context.accounts.get(plan.bankAccount)?.isHidden)
    .map(status =>
      compact({
        shop: status.plan.shop,
        provider: status.plan.provider,
        total: toAmount(status.plan.total),
        paid: `${status.paidCount} of ${status.plan.count}`,
        left_to_pay: toAmount(status.leftAmount),
        next_date: status.nextDate,
        next_amount:
          status.nextAmount == null ? null : toAmount(status.nextAmount),
        later_dates: status.plan.dates.slice(status.paidCount + 1),
        account: accountName(context, status.plan.bankAccount),
        category: status.plan.category
          ? context.categories.get(status.plan.category)?.name
          : null,
      }),
    );
  const refunds = (await listRefunds()).open
    .filter(({ purchase }) => !context.accounts.get(purchase.account)?.isHidden)
    .map(({ purchase, left, daysWaiting }) =>
      compact({
        purchase: purchase.payeeName,
        date: purchase.date,
        still_to_come_back: toAmount(left),
        days_waiting: daysWaiting,
        notes: purchase.notes,
      }),
    );
  return {
    today,
    until: end,
    scheduled: bills.slice(0, AI_MAX_ROWS),
    pay_in_n: plans,
    refunds_waiting: refunds,
  };
}

export async function getOutlook(
  context: AiContext,
  { months = 3 }: { months?: number },
) {
  const accountIds = visibleAccounts(context)
    .filter(account => !account.closed && !account.offbudget)
    .map(account => account.id);
  if (accountIds.length === 0) {
    throw new AiToolError('There is no budget account to look at.');
  }
  const outlook = await forecastApp.handlers['guapwise/outlook']({
    months,
    accountIds,
  });
  return {
    from: outlook.startDate,
    to: outlook.endDate,
    counts:
      'Scheduled bills and income, and Pay in N. Not everyday spending, and not money that is not scheduled.',
    accounts: outlook.accounts.map(account =>
      compact({
        name: account.name,
        balance_after_today: toAmount(account.balance),
        lowest_balance: toAmount(account.lowest.balance),
        lowest_on: account.lowest.date,
        below_zero_from: account.firstBelowZero,
      }),
    ),
    days: outlook.rows
      .filter(row => row.moves.length > 0)
      .slice(0, AI_MAX_ROWS)
      .map(row => ({
        date: row.date,
        moves: row.moves.map(move =>
          compact({
            name: move.isTransfer
              ? 'Transfer between accounts'
              : (move.name ?? 'Already recorded'),
            amount: toAmount(move.amount),
            account: accountName(context, move.accountId),
          }),
        ),
        balances: Object.fromEntries(
          Object.entries(row.balances).map(([id, balance]) => [
            accountName(context, id) ?? id,
            toAmount(balance),
          ]),
        ),
      })),
  };
}

export async function getOverview(context: AiContext) {
  const month = monthUtils.currentMonth();
  await readyMonth(month);
  const balanceOf = await balances();
  const hidden = notHidden(context, 't.account');
  const unsorted = await db.first<{ total: number }>(
    `SELECT COUNT(*) AS total FROM ${ALIVE} t ${JOINS}
     WHERE ${NEEDS_CATEGORY}${hidden.sql}`,
    hidden.params,
  );
  const needs = await getCategoryNeeds(month);
  let needed = 0;
  for (const { need } of needs.values()) needed += need;
  const overspent = [...context.categories.values()]
    .filter(category => !category.isIncome)
    .map(category => ({
      name: category.name,
      available: toAmount(cell(month, `leftover-${category.id}`)),
    }))
    .filter(category => category.available < 0);
  return compact({
    today: monthUtils.currentDay(),
    currency: context.currency,
    permission:
      context.access.permission === 'change' ? 'look and change' : 'only look',
    money_rules: context.access.rules.trim(),
    accounts: visibleAccounts(context)
      .filter(account => !account.closed)
      .map(account =>
        compact({
          name: account.name,
          in_budget: account.offbudget === 0 ? true : 'no, only followed',
          balance: toAmount(balanceOf.get(account.id) ?? 0),
          currency:
            account.currency === context.currency ? null : account.currency,
        }),
      ),
    unassigned_now: toAmount(await unassignedNow()),
    this_month: {
      month,
      income_received: toAmount(cell(month, 'total-income')),
      assigned: toAmount(-cell(month, 'total-budgeted')),
      activity: toAmount(cell(month, 'total-spent')),
      targets_still_need: toAmount(needed),
    },
    overspent_categories: overspent,
    transactions_without_category: unsorted?.total ?? 0,
  });
}
