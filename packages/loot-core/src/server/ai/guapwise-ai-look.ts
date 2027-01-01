// GuapWise: the tools a connected AI looks at the budget with. None of them
// changes anything, and none shows an account the user hid.
import { aqlQuery } from '#server/aql';
import { createAllBudgets } from '#server/budget/base';
import { getCategoryNeeds } from '#server/budget/guapwise-auto-assign';
import {
  budgetAmountSql,
  EXCHANGE_CELL,
  inBudgetCurrency,
} from '#server/budget/guapwise-exchange';
import { getPaidScheduleIds } from '#server/budget/guapwise-scheduled-bills';
import * as db from '#server/db';
import { app as forecastApp } from '#server/forecast/app';
import type { OutlookRow } from '#server/forecast/guapwise-outlook';
import {
  getPayInNPlanIds,
  listPayInNPlans,
} from '#server/schedules/guapwise-pay-in-n';
import { listRefunds } from '#server/schedules/guapwise-refunds';
import * as sheet from '#server/sheet';
import {
  accountCurrency,
  currencyRateOn,
} from '#server/transactions/guapwise-transfer-currency';
import { getRules, runRules } from '#server/transactions/transaction-rules';
import { AI_MAX_ROWS } from '#shared/guapwise-ai';
import { convertAmount } from '#shared/guapwise-currency';
import {
  DIFFERENT_PAYEES_PREFIX,
  findDuplicatePayees,
  readDifferentPayees,
} from '#shared/guapwise-duplicate-payees';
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
import type {
  RuleActionEntity,
  RuleConditionEntity,
  ScheduleEntity,
} from '#types/models';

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

export async function balances(): Promise<Map<string, number>> {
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

/** What is still scheduled from or into an account, by name. */
export async function scheduledFrom(accountId: string): Promise<string[]> {
  const { data }: { data: ScheduleEntity[] } = await aqlQuery(
    q('schedules').filter({ completed: false }).select('*'),
  );
  const payees = new Map(
    (await db.getPayees()).map(payee => [payee.id, payee]),
  );
  return data
    .filter(
      ({ _account, _payee }) =>
        _account === accountId ||
        payees.get(_payee)?.transfer_acct === accountId,
    )
    .map(
      schedule =>
        schedule.name ||
        payees.get(schedule._payee)?.name ||
        'a scheduled transaction',
    );
}

/** Every note, by what it is on. */
export async function readNotes(): Promise<Map<string, string>> {
  const rows = await db.all<{ id: string; note: string | null }>(
    `SELECT id, note FROM notes WHERE note IS NOT NULL AND note != ''`,
  );
  return new Map(rows.map(({ id, note }) => [id, note?.trim() ?? '']));
}

export async function listAccounts(
  context: AiContext,
  { closed = false }: { closed?: boolean } = {},
) {
  const balanceOf = await balances();
  const notes = await readNotes();
  const accounts = [];
  for (const account of visibleAccounts(context)) {
    if (account.closed && !closed) continue;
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
        closed: account.closed === 1,
        balance: toAmount(balance),
        notes: notes.get(`account-${account.id}`),
        ...otherCurrency(context, account.id, balance, monthUtils.currentDay()),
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

/**
 * For an amount in an account that holds another currency: which one, and
 * what it is in the budget's currency, the way the budget counts it.
 */
function otherCurrency(
  context: AiContext,
  accountId: string,
  cents: number,
  day: string,
) {
  const currency = context.accounts.get(accountId)?.currency;
  return currency && currency !== context.currency
    ? {
        currency,
        in_budget_currency: toAmount(inBudgetCurrency(accountId, cents, day)),
      }
    : {};
}

/** As `monthNoteId` in the app's CategoryPane. */
export function monthNoteId(categoryId: string, month: string) {
  return `gw-month-note:${categoryId}:${month}`;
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
  const notes = await readNotes();
  const hidden = [];
  let needed = 0;
  for (const category of context.categories.values()) {
    if (category.isHidden) {
      const available = toAmount(cell(month, `leftover-${category.id}`));
      hidden.push({
        name: category.name,
        ...(available && !category.isIncome ? { available } : {}),
      });
      continue;
    }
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
        notes: notes.get(category.id),
        notes_this_month: notes.get(monthNoteId(category.id, month)),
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
    ...compact({
      exchange_rates: toAmount(cell(month, EXCHANGE_CELL)) || null,
      notes: notes.get(`budget-${month}`),
      hidden_categories: hidden,
    }),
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
    ...otherCurrency(
      context,
      row.account,
      row.amount,
      db.fromDateRepr(row.date),
    ),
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
  const amount = budgetAmountSql('t.amount', 't.account', 't.date');
  // Money sent out of the budget with a category (a loan payment) is
  // spending; other transfers only move money around.
  const rows = await db.all<{
    name: string;
    spent: number;
    received: number;
    count: number;
  }>(
    `SELECT ${key} AS name,
       SUM(CASE WHEN IFNULL(c.is_income, 0) = 0 THEN ${amount} ELSE 0 END) AS spent,
       SUM(CASE WHEN c.is_income = 1 THEN ${amount} ELSE 0 END) AS received,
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
          id: schedule.id,
          date,
          late: date < today,
          name:
            schedule.name ||
            payeeName(context, payees.get(schedule._payee)) ||
            'Scheduled transaction',
          amount: toAmount(amount),
          ...otherCurrency(
            context,
            schedule._account,
            amount,
            date < today ? date : today,
          ),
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
        id: status.id,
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
        id: purchase.id,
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

export type WhatIf = {
  date: string;
  amount: number;
  account: string;
  name?: string;
};

type Wish = { date: string; accountId: string; amount: number; name: string };

/** The same days with the money of each wish in or out from its date on. */
function withWishes(rows: OutlookRow[], wishes: Wish[]): OutlookRow[] {
  const dates = new Set(rows.map(row => row.date));
  const days = [...rows];
  for (const { date } of wishes) {
    if (dates.has(date)) continue;
    dates.add(date);
    const before = rows.filter(row => row.date < date).at(-1);
    days.push({ date, balances: { ...before?.balances }, moves: [] });
  }
  return days
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(row => {
      const own = { ...row.balances };
      for (const { date, accountId, amount } of wishes) {
        if (date <= row.date && own[accountId] != null) {
          own[accountId] += amount;
        }
      }
      return {
        date: row.date,
        balances: own,
        moves: [
          ...wishes
            .filter(wish => wish.date === row.date)
            .map(({ name, amount, accountId }) => ({
              name,
              amount,
              accountId,
            })),
          ...row.moves,
        ],
      };
    });
}

export async function getOutlook(
  context: AiContext,
  { months = 3, what_if: ideas = [] }: { months?: number; what_if?: WhatIf[] },
) {
  const today = monthUtils.currentDay();
  const wishes = ideas.map((idea, index) => {
    const where = `what_if[${index}]`;
    const account = findAccount(context, idea.account);
    if (account.closed || account.offbudget) {
      throw new AiToolError(`${where}: pick an open account in the budget.`);
    }
    if (idea.date < today) {
      throw new AiToolError(`${where}: ${idea.date} has passed.`);
    }
    return {
      date: idea.date,
      accountId: account.id,
      amount: toCents(idea.amount, `${where} amount`),
      name: idea.name ?? 'What if',
    };
  });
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
  for (const wish of wishes) {
    if (wish.date > outlook.endDate) {
      throw new AiToolError(
        `${wish.date} is past the end of this outlook, ${outlook.endDate}. Ask for more months.`,
      );
    }
  }
  const rows = withWishes(outlook.rows, wishes);
  const accounts = outlook.accounts.map(account => {
    if (!wishes.some(wish => wish.accountId === account.id)) return account;
    const days = rows.flatMap(({ date, balances: day }) =>
      day[account.id] == null ? [] : [{ date, balance: day[account.id] }],
    );
    return {
      ...account,
      lowest: days.reduce(
        (low, day) => (day.balance < low.balance ? day : low),
        days[0] ?? account.lowest,
      ),
      firstBelowZero: days.find(day => day.balance < 0)?.date ?? null,
    };
  });
  return {
    from: outlook.startDate,
    to: outlook.endDate,
    ...(wishes.length > 0
      ? {
          what_if:
            'The amounts of what_if are counted in everything below. Nothing was added to the budget.',
        }
      : {}),
    counts:
      'Scheduled bills and income, and Pay in N. Not everyday spending, and not money that is not scheduled.',
    accounts: accounts.map(account =>
      compact({
        name: account.name,
        balance_after_today: toAmount(account.balance),
        lowest_balance: toAmount(account.lowest.balance),
        lowest_on: account.lowest.date,
        below_zero_from: account.firstBelowZero,
      }),
    ),
    days: rows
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

export type AiPayee = {
  id: string;
  name: string;
  transactions: number;
  last: string | null;
};

/**
 * Payees the AI may know: those used in an account it sees, and those not
 * used at all. Counts leave hidden accounts out.
 */
export async function loadPayees(context: AiContext): Promise<AiPayee[]> {
  const hidden = notHidden(context, 't.account');
  const seen = await db.all<AiPayee>(
    `SELECT p.id, p.name, COUNT(t.id) AS transactions, MAX(t.date) AS last
     FROM payees p
     LEFT JOIN ${ALIVE} t ON t.payee = p.id AND t.is_child = 0${hidden.sql}
     WHERE p.tombstone = 0 AND p.transfer_acct IS NULL AND p.name != ''
     GROUP BY p.id ORDER BY p.name COLLATE NOCASE`,
    hidden.params,
  );
  if (hidden.params.length === 0) return seen;
  const elsewhere = new Set(
    (
      await db.all<{ payee: string }>(
        `SELECT DISTINCT payee FROM ${ALIVE} WHERE account IN (${hidden.params.map(() => '?').join(', ')})`,
        hidden.params,
      )
    ).map(row => row.payee),
  );
  return seen.filter(
    payee => payee.transactions > 0 || !elsewhere.has(payee.id),
  );
}

export function findPayee(payees: AiPayee[], wanted: string): AiPayee {
  const name = wanted.trim().toLowerCase();
  const byId = payees.find(payee => payee.id === wanted);
  const found = byId
    ? [byId]
    : payees.filter(payee => payee.name.trim().toLowerCase() === name);
  if (found.length === 1) return found[0];
  throw new AiToolError(
    found.length > 1
      ? `Several payees are called "${wanted}". Use the id: ${found.map(({ id, transactions }) => `${id} (${transactions} transactions)`).join(', ')}`
      : `No payee is called "${wanted}". Look with list_payees.`,
  );
}

function describePayee({ id, name, transactions, last }: AiPayee) {
  return compact({
    id,
    name,
    transactions,
    last: last ? db.fromDateRepr(Number(last)) : null,
  });
}

export async function listPayees(
  context: AiContext,
  {
    search,
    look_alikes: lookAlikes = false,
    limit = 100,
  }: { search?: string; look_alikes?: boolean; limit?: number },
) {
  const words = search?.trim().toLowerCase().split(/\s+/) ?? [];
  const payees = await loadPayees(context);
  const fits = (payee: AiPayee) =>
    words.every(word => payee.name.toLowerCase().includes(word));
  if (lookAlikes) {
    const prefs = await db.all<{ id: string; value: string | null }>(
      `SELECT id, value FROM preferences WHERE id LIKE '${DIFFERENT_PAYEES_PREFIX}%'`,
    );
    const groups = findDuplicatePayees(
      payees,
      readDifferentPayees(
        Object.fromEntries(prefs.map(({ id, value }) => [id, value ?? ''])),
      ),
    ).filter(group => group.some(fits));
    return {
      total: groups.length,
      look_alikes: groups
        .slice(0, limit)
        .map(group => group.map(describePayee)),
    };
  }
  const found = payees
    .filter(fits)
    .sort((a, b) => b.transactions - a.transactions);
  return {
    total: found.length,
    payees: found.slice(0, limit).map(describePayee),
  };
}

const FIELDS: Record<string, string> = {
  payee: 'the payee',
  imported_payee: 'the bank text',
  payee_name: 'the payee',
  account: 'the account',
  category: 'the category',
  amount: 'the amount',
  'amount-inflow': 'money in',
  'amount-outflow': 'money out',
  date: 'the date',
  notes: 'the notes',
  cleared: 'cleared',
};

const OPS: Record<string, string> = {
  isapprox: 'is about',
  isbetween: 'is between',
  oneOf: 'is one of',
  notOneOf: 'is none of',
  isNot: 'is not',
  doesNotContain: 'does not contain',
  hasTags: 'has the tags',
  gt: 'is more than',
  gte: 'is at least',
  lt: 'is less than',
  lte: 'is at most',
};

/** The user's own rules in plain words; what belongs to a bill is left out. */
export async function describeRules(
  context: AiContext,
): Promise<Array<{ id: string; when: string; then: string }>> {
  const payees = new Map(
    (await db.getPayees()).map(payee => [payee.id, payee]),
  );
  const known = new Set((await loadPayees(context)).map(({ id }) => id));
  const ofBills = new Set(
    (
      await db.all<{ rule: string }>(
        'SELECT rule FROM schedules WHERE tombstone = 0',
      )
    ).map(row => row.rule),
  );
  const isSecret = (field: string, id: unknown) => {
    if (typeof id !== 'string') return false;
    const account =
      field === 'account'
        ? id
        : field === 'payee'
          ? payees.get(id)?.transfer_acct
          : null;
    return (
      (account != null && context.accounts.get(account)?.isHidden === true) ||
      (field === 'payee' && !account && payees.has(id) && !known.has(id))
    );
  };
  const one = (field: string, value: unknown): string => {
    if (typeof value === 'number') {
      return field.startsWith('amount')
        ? String(toAmount(value))
        : String(value);
    }
    if (typeof value === 'string') {
      if (field === 'payee') {
        const payee = payees.get(value);
        return payee
          ? (payeeName(context, {
              name: payee.name,
              transfer_acct: payee.transfer_acct ?? null,
            }) ?? value)
          : 'a removed payee';
      }
      if (field === 'account') {
        return accountName(context, value) ?? 'a removed account';
      }
      if (field === 'category') {
        return context.categories.get(value)?.name ?? 'a removed category';
      }
      return `"${value}"`;
    }
    if (value && typeof value === 'object' && 'num1' in value) {
      const { num1, num2 } = value as { num1: number; num2: number };
      return `${toAmount(num1)} and ${toAmount(num2)}`;
    }
    return value == null ? 'empty' : JSON.stringify(value);
  };
  const values = (field: string, value: unknown) =>
    Array.isArray(value)
      ? value.map(each => one(field, each)).join(', ')
      : one(field, value);
  const condition = ({ field, op, value }: RuleConditionEntity) =>
    `${FIELDS[field] ?? field} ${OPS[op] ?? op} ${values(field, value)}`;
  const action = (each: RuleActionEntity) => {
    if (each.op === 'set') {
      const field = each.field ?? '';
      return `set ${FIELDS[field] ?? field} to ${each.options?.template || each.options?.formula || values(field, each.value)}`;
    }
    if (each.op === 'prepend-notes') {
      return `put "${each.value}" before the notes`;
    }
    if (each.op === 'append-notes') {
      return `put "${each.value}" after the notes`;
    }
    if (each.op === 'delete-transaction') return 'delete the transaction';
    return each.op.replaceAll('-', ' ');
  };
  return getRules().flatMap(rule => {
    const { id, conditions, conditionsOp, actions } = rule.serialize();
    const parts: Array<{ field?: string; value?: unknown }> = [
      ...conditions,
      ...actions.map((each: RuleActionEntity) =>
        each.op === 'set' ? each : {},
      ),
    ];
    const isHidden = parts.some(({ field, value }) =>
      [value].flat().some((each: unknown) => isSecret(field ?? '', each)),
    );
    if (ofBills.has(id) || isHidden) return [];
    return [
      {
        id,
        when: conditions
          .map(condition)
          .join(conditionsOp === 'or' ? ' or ' : ' and '),
        then: actions.map(action).join(', '),
      },
    ];
  });
}

export async function listRules(
  context: AiContext,
  { search }: { search?: string } = {},
) {
  const words = search?.trim().toLowerCase().split(/\s+/) ?? [];
  const rules = (await describeRules(context)).filter(({ when, then }) =>
    words.every(word => `${when} ${then}`.toLowerCase().includes(word)),
  );
  return { total: rules.length, rules: rules.slice(0, AI_MAX_ROWS) };
}

export async function getNetWorth(
  context: AiContext,
  { months = 12 }: { months?: number } = {},
) {
  const last = monthUtils.currentMonth();
  const first = monthUtils.subMonths(last, months - 1);
  const hidden = notHidden(context, 't.account');
  const rows = await db.all<{
    account: string;
    month: number;
    amount: number;
  }>(
    `SELECT t.account, t.date / 100 AS month, SUM(t.amount) AS amount
     FROM ${ALIVE} t WHERE t.is_parent = 0${hidden.sql}
     GROUP BY t.account, t.date / 100`,
    hidden.params,
  );
  const unknown = new Set<string>();
  const history = [];
  for (const month of monthUtils.rangeInclusive(first, last)) {
    const until = Number(month.replace('-', ''));
    const day =
      month === last
        ? monthUtils.currentDay()
        : monthUtils.lastDayOfMonth(month);
    let have = 0;
    let owe = 0;
    for (const account of visibleAccounts(context)) {
      const own = rows
        .filter(row => row.account === account.id && row.month <= until)
        .reduce((sum, row) => sum + row.amount, 0);
      if (own === 0) continue;
      const rate = await currencyRateOn(await accountCurrency(account.id), day);
      if (rate == null) {
        unknown.add(account.name);
        continue;
      }
      const amount = convertAmount(own, rate, 1);
      if (amount > 0) have += amount;
      else owe -= amount;
    }
    history.push({
      month,
      has: toAmount(have),
      owes: toAmount(owe),
      net_worth: toAmount(have - owe),
    });
  }
  return compact({
    currency: context.currency,
    now: history.at(-1),
    change_over_period: toAmount(
      Math.round(
        ((history.at(-1)?.net_worth ?? 0) - history[0].net_worth) * 100,
      ),
    ),
    months: history,
    left_out_no_exchange_rate: [...unknown],
  });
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
