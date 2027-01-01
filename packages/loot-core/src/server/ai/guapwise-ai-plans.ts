// GuapWise: what a connected AI can do about money that is still to move:
// scheduled bills and income, refunds the user waits for, and Pay in N.
import { linkBillPayments } from '#server/accounts/guapwise-smart-sync';
import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import {
  createSchedule,
  deleteSchedule,
  skipNextDate,
  updateSchedule,
} from '#server/schedules/app';
import {
  addPaymentToPayInNPlans,
  createPayInNPlan,
  getPayInNPlanIds,
  listPayInNPlans,
  payNextPayInN,
  payOffPayInN,
} from '#server/schedules/guapwise-pay-in-n';
import {
  expectRefund,
  linkRefund,
  listRefunds,
  stopRefund,
} from '#server/schedules/guapwise-refunds';
import {
  getRuleIdFromScheduleId,
  getRules,
  updateRule,
} from '#server/transactions/transaction-rules';
import type { PayInNEvery } from '#shared/guapwise-pay-in-n';
import * as monthUtils from '#shared/months';
import { q } from '#shared/query';
import { getOccurrencesBetween, getScheduledAmount } from '#shared/schedules';
import type {
  RecurConfig,
  RuleActionEntity,
  RuleConditionEntity,
  ScheduleEntity,
} from '#types/models';

import {
  accountName,
  AiToolError,
  askFirst,
  compact,
  find,
  findAccount,
  findCategory,
  findExpenseCategory,
  inWords,
  isSameName,
  money,
  payeeName,
  toAmount,
  toCents,
} from './guapwise-ai-data';
import type { AiAccount, AiContext } from './guapwise-ai-data';
import {
  accountMoney,
  change,
  checkMayMove,
  getLoaded,
  leftToAssign,
  payeeMaker,
  transferPayee,
} from './guapwise-ai-edit';
import { describeTransactions } from './guapwise-ai-look';

type Bill = Pick<ScheduleEntity, 'id' | 'next_date'> & {
  name: string;
  ownName: string | null;
  account: string | null;
  payee: string | null;
  amount: ScheduleEntity['_amount'];
  amountOp: string;
  date: string | RecurConfig;
};

async function loadBills(context: AiContext): Promise<Bill[]> {
  const planIds = await getPayInNPlanIds();
  const payees = new Map(
    (await db.getPayees()).map(payee => [
      payee.id,
      { name: payee.name, transfer_acct: payee.transfer_acct ?? null },
    ]),
  );
  const { data }: { data: ScheduleEntity[] } = await aqlQuery(
    q('schedules').filter({ completed: false }).select('*'),
  );
  return data
    .filter(
      schedule =>
        !planIds.has(schedule.id) &&
        !context.accounts.get(schedule._account)?.isHidden,
    )
    .map(schedule => ({
      id: schedule.id,
      name:
        schedule.name ||
        payeeName(context, payees.get(schedule._payee)) ||
        'Scheduled transaction',
      ownName: schedule.name ?? null,
      next_date: schedule.next_date,
      account: schedule._account ?? null,
      payee: schedule._payee ?? null,
      amount: schedule._amount,
      amountOp: schedule._amountOp,
      date: schedule._date,
    }));
}

async function findBill(context: AiContext, wanted: string) {
  return find(
    await loadBills(context),
    wanted,
    'bills',
    bill =>
      `${bill.next_date}, ${toAmount(getScheduledAmount(bill.amount))}, ${accountName(context, bill.account) ?? 'no account'}`,
  );
}

type Repeat = {
  repeat_unit?: 'never' | 'week' | 'month' | 'year';
  repeat_every?: number;
  ends_on?: string;
};

const FREQUENCY = {
  week: 'weekly',
  month: 'monthly',
  year: 'yearly',
} as const;

function makeDate(date: string, repeat: Repeat): string | RecurConfig {
  const { repeat_unit: unit = 'never', repeat_every: every = 1 } = repeat;
  if (unit === 'never') {
    if (repeat.repeat_every != null || repeat.ends_on) {
      throw new AiToolError('A bill that repeats needs its repeat_unit.');
    }
    return date;
  }
  if (repeat.ends_on && repeat.ends_on < date) {
    throw new AiToolError('ends_on is before the first date.');
  }
  return {
    frequency: FREQUENCY[unit],
    interval: every,
    patterns: [],
    skipWeekend: false,
    weekendSolveMode: 'after',
    endMode: repeat.ends_on ? 'on_date' : 'never',
    ...(repeat.ends_on ? { endDate: repeat.ends_on } : {}),
    start: date,
  };
}

/** The same repeat, from a new next date on. */
function moveRepeat(old: RecurConfig, from: string, to: string): RecurConfig {
  const [only, ...others] = old.patterns ?? [];
  // "On the 31st" goes along with the date; anything more special stays
  const isPlainDay = only?.type === 'day' && others.length === 0;
  const gone =
    old.endMode === 'after_n_occurrences' && old.endOccurrences != null
      ? getOccurrencesBetween(
          { op: 'is', field: 'date', value: old },
          old.start,
          from,
        ).length
      : 0;
  return {
    ...old,
    patterns: isPlainDay ? [] : old.patterns,
    ...(old.endOccurrences != null
      ? { endOccurrences: Math.max(1, old.endOccurrences - gone) }
      : {}),
    start: to,
  };
}

function setField(
  actions: RuleActionEntity[],
  field: 'category' | 'notes',
  value: string | null,
): RuleActionEntity[] {
  const kept = actions.filter(
    action =>
      !(
        action.op === 'set' &&
        action.field === field &&
        !action.options?.splitIndex
      ),
  );
  return value ? [...kept, { op: 'set', field, value }] : kept;
}

/** Category and notes live with the rule behind a bill. */
async function saveOnRule(
  billId: string,
  fields: { category?: string | null; notes?: string | null },
) {
  const ruleId = await getRuleIdFromScheduleId(billId);
  const rule = getRules().find(each => each.id === ruleId);
  if (!rule) return;
  let { actions } = rule.serialize() as { actions: RuleActionEntity[] };
  if (fields.category !== undefined) {
    actions = setField(actions, 'category', fields.category);
  }
  if (fields.notes !== undefined) {
    actions = setField(actions, 'notes', fields.notes);
  }
  await updateRule({ id: rule.id, actions });
}

async function checkBillName(name: string, ownId?: string) {
  const taken = await db.first<{ id: string }>(
    'SELECT id FROM schedules WHERE tombstone = 0 AND name = ?',
    [name.trim()],
  );
  if (taken && taken.id !== ownId) {
    throw new AiToolError(
      `There is a bill called "${name.trim()}" already. Give this one another name.`,
    );
  }
}

/** The category a bill may have, like a payment that moves today. */
function billCategory(
  context: AiContext,
  wanted: string | undefined,
  account: AiAccount,
  target: AiAccount | null,
) {
  if (!wanted) return null;
  const category = findCategory(context, wanted);
  if (account.offbudget) {
    throw new AiToolError(
      `"${account.name}" is only followed, so its transactions have no category.`,
    );
  }
  if (target && !target.offbudget) {
    throw new AiToolError(
      'A transfer between two budget accounts has no category; the money stays in the budget.',
    );
  }
  return category;
}

function describeRepeat(date: string | RecurConfig) {
  if (typeof date === 'string') return 'once';
  const unit = {
    daily: 'day',
    weekly: 'week',
    monthly: 'month',
    yearly: 'year',
  }[date.frequency];
  const every = date.interval ?? 1;
  return every > 1 ? `every ${every} ${unit}s` : `every ${unit}`;
}

async function describeBill(context: AiContext, id: string) {
  const bill = (await loadBills(context)).find(each => each.id === id);
  if (!bill) return {};
  const ruleId = await getRuleIdFromScheduleId(id);
  const actions: RuleActionEntity[] =
    getRules()
      .find(each => each.id === ruleId)
      ?.serialize().actions ?? [];
  const category = actions.find(
    action => action.op === 'set' && action.field === 'category',
  );
  return {
    bill: compact({
      id: bill.id,
      name: bill.name,
      next_date: bill.next_date,
      amount: toAmount(getScheduledAmount(bill.amount)),
      account: accountName(context, bill.account),
      repeats: describeRepeat(bill.date),
      category:
        category && 'value' in category
          ? context.categories.get(String(category.value))?.name
          : null,
    }),
  };
}

export type AddBillArgs = Repeat & {
  name?: string;
  payee?: string;
  transfer_to?: string;
  account: string;
  amount: number;
  amount_varies?: boolean;
  date: string;
  category?: string;
  notes?: string;
  adds_itself?: boolean;
};

export async function addBill(context: AiContext, args: AddBillArgs) {
  const account = findAccount(context, args.account);
  const target = args.transfer_to
    ? findAccount(context, args.transfer_to)
    : null;
  checkMayMove(account, target);
  if (Boolean(args.payee?.trim()) === Boolean(target)) {
    throw new AiToolError('Give either a payee or transfer_to.');
  }
  const amount = toCents(args.amount);
  if (amount === 0) throw new AiToolError('The amount is 0.');
  if (args.date < monthUtils.currentDay()) {
    throw new AiToolError(
      `${args.date} has passed. Send the next date it is due; for a payment that was made, use add_transactions.`,
    );
  }
  const category = billCategory(context, args.category, account, target);
  const name = args.name?.trim() || null;
  if (name) await checkBillName(name);
  const same = (await loadBills(context)).find(
    bill =>
      bill.account === account.id &&
      getScheduledAmount(bill.amount) === amount &&
      isSameName(bill.name, name ?? args.payee ?? ''),
  );
  if (same) {
    throw new AiToolError(
      `That bill is there already, next on ${same.next_date} (id ${same.id}). Use edit_bill to change it.`,
    );
  }
  const date = makeDate(args.date, args);
  const shown = name ?? args.payee?.trim() ?? `a transfer to ${target?.name}`;
  const summary = `Scheduled ${shown}, ${accountMoney(context, account, amount)}, from ${monthUtils.format(args.date, 'd MMM yyyy')}, ${describeRepeat(date)}`;
  let id = '';
  const done = await change(
    { summary, accounts: [account.id, ...(target ? [target.id] : [])] },
    async () => {
      const payee = target
        ? await transferPayee(target)
        : await payeeMaker()(args.payee ?? '');
      id = await createSchedule({
        schedule: {
          ...(name ? { name } : {}),
          posts_transaction: args.adds_itself ?? false,
        },
        conditions: [
          { op: 'is', field: 'payee', value: payee },
          { op: 'is', field: 'account', value: account.id },
          {
            op: args.amount_varies ? 'isapprox' : 'is',
            field: 'amount',
            value: amount,
          },
          { op: 'isapprox', field: 'date', value: date },
        ] as RuleConditionEntity[],
      });
      if (category || args.notes) {
        await saveOnRule(id, {
          ...(category ? { category: category.id } : {}),
          ...(args.notes ? { notes: args.notes } : {}),
        });
      }
    },
  );
  return {
    change: done,
    result: { done: summary, ...(await describeBill(context, id)) },
  };
}

export type EditBillArgs = Repeat & {
  bill: string;
  name?: string;
  amount?: number;
  date?: string;
  account?: string;
  category?: string | null;
  notes?: string;
  skip_next?: boolean;
  paid_by?: string;
  finished?: boolean;
};

export async function editBill(context: AiContext, args: EditBillArgs) {
  const bill = await findBill(context, args.bill);
  const {
    bill: _bill,
    skip_next: skips,
    paid_by: paidBy,
    finished,
    ...fields
  } = args;
  const isEdited = Object.keys(fields).length > 0;
  if (
    [isEdited, Boolean(skips), Boolean(paidBy), Boolean(finished)].filter(
      Boolean,
    ).length !== 1
  ) {
    throw new AiToolError(
      'Do one thing at a time: change the bill, skip_next, paid_by, or finished.',
    );
  }
  if (paidBy) {
    const { row } = await getLoaded(context, paidBy);
    const amount = getScheduledAmount(bill.amount);
    if (row.schedule || row.amount < 0 !== amount < 0) {
      throw new AiToolError(
        row.schedule
          ? 'That transaction belongs to a bill already.'
          : 'That money goes the other way, so it did not pay this bill.',
      );
    }
    const summary = `Linked the payment of ${monthUtils.format(row.date, 'd MMM yyyy')} to the bill ${bill.name}`;
    const done = await change({ summary, accounts: [row.account] }, () =>
      linkBillPayments({
        id: bill.id,
        transactionIds: [paidBy],
        isForOpenDate: true,
      }),
    );
    return {
      change: done,
      result: { done: summary, ...(await describeBill(context, bill.id)) },
    };
  }
  const repeats = typeof bill.date !== 'string';
  if (skips && !repeats) {
    throw new AiToolError(
      `"${bill.name}" comes only once, so there is nothing after it. Send finished, or a new date.`,
    );
  }

  const old = bill.account ? context.accounts.get(bill.account) : undefined;
  const account = args.account ? findAccount(context, args.account) : old;
  const payee = bill.payee
    ? (await db.getPayees()).find(({ id }) => id === bill.payee)
    : undefined;
  const target = payee?.transfer_acct
    ? (context.accounts.get(payee.transfer_acct) ?? null)
    : null;
  if (args.account && account) checkMayMove(account, target);
  const category =
    args.category == null || !account
      ? null
      : billCategory(context, args.category, account, target);
  const amount = args.amount == null ? null : toCents(args.amount);
  if (amount === 0) throw new AiToolError('The amount is 0.');
  if (args.date && args.date < monthUtils.currentDay()) {
    throw new AiToolError(`${args.date} has passed. Send the next due date.`);
  }
  if (args.name) await checkBillName(args.name, bill.id);

  let date: string | RecurConfig | null = null;
  if (args.repeat_unit) {
    date = makeDate(args.date ?? bill.next_date, args);
  } else if (args.repeat_every != null) {
    throw new AiToolError('repeat_every needs its repeat_unit.');
  } else if (args.date || args.ends_on) {
    const next = args.date ?? bill.next_date;
    if (typeof bill.date === 'string') {
      if (args.ends_on) {
        throw new AiToolError(`"${bill.name}" comes only once.`);
      }
      date = next;
    } else {
      date = {
        ...moveRepeat(bill.date, bill.next_date, next),
        ...(args.ends_on
          ? { endMode: 'on_date' as const, endDate: args.ends_on }
          : {}),
      };
    }
  }

  const summary = finished
    ? `Marked the bill ${bill.name} as finished`
    : skips
      ? `Skipped ${bill.name} of ${monthUtils.format(bill.next_date, 'd MMM yyyy')}`
      : `Changed the bill ${bill.name} (${Object.keys(fields).join(', ').replaceAll('_', ' ')})`;
  const touched = [bill.account, account?.id].filter(id => id != null);
  const done = await change({ summary, accounts: touched }, async () => {
    if (skips) {
      await skipNextDate({ id: bill.id });
      return;
    }
    if (finished) {
      await updateSchedule({ schedule: { id: bill.id, completed: true } });
      return;
    }
    await updateSchedule({
      schedule: {
        id: bill.id,
        ...(args.name ? { name: args.name.trim() } : {}),
      },
      conditions: [
        ...(args.account && account
          ? [{ op: 'is', field: 'account', value: account.id }]
          : []),
        ...(amount == null
          ? []
          : [
              {
                op: bill.amountOp === 'is' ? 'is' : 'isapprox',
                field: 'amount',
                value: amount,
              },
            ]),
        ...(date == null
          ? []
          : [{ op: 'isapprox', field: 'date', value: date }]),
      ] as RuleConditionEntity[],
      // Otherwise a late bill would move to its next date unpaid
      resetNextDate: date != null,
    });
    if (args.category !== undefined || args.notes !== undefined) {
      await saveOnRule(bill.id, {
        ...(args.category !== undefined
          ? { category: category?.id ?? null }
          : {}),
        ...(args.notes !== undefined ? { notes: args.notes || null } : {}),
      });
    }
  });
  return {
    change: done,
    result: { done: summary, ...(await describeBill(context, bill.id)) },
  };
}

export async function removeBill(
  context: AiContext,
  args: { bill: string; confirmed?: boolean },
) {
  const bill = await findBill(context, args.bill);
  const summary = `Removed the bill ${bill.name}`;
  if (!args.confirmed) {
    return askFirst(summary, {
      ...(await describeBill(context, bill.id)),
      keeps: 'Payments already made stay.',
    });
  }
  const done = await change(
    { summary, accounts: bill.account ? [bill.account] : [] },
    () => deleteSchedule({ id: bill.id }),
  );
  return { change: done, result: { done: summary } };
}

export type TrackRefundArgs = {
  purchase: string;
  action: 'expect' | 'received' | 'stop';
  amount?: number;
  refund?: string;
};

export async function trackRefund(context: AiContext, args: TrackRefundArgs) {
  const purchase = await getLoaded(context, args.purchase);
  const { row } = purchase;
  const what = `${purchase.payeeName ?? 'a purchase'} of ${monthUtils.format(row.date, 'd MMM yyyy')}`;
  if (row.amount >= 0 || purchase.transferAccount) {
    throw new AiToolError(
      'The purchase must be money that went out, and not a transfer.',
    );
  }
  const list = await listRefunds();
  const known = [...list.open, ...list.done];
  const account = findAccount(context, row.account);
  if (args.amount != null && args.action !== 'expect') {
    throw new AiToolError('The amount is only for a refund to expect.');
  }
  if (Boolean(args.refund) !== (args.action === 'received')) {
    throw new AiToolError(
      'received needs the id of the money that came back, as refund. The other actions do not take it.',
    );
  }

  if (args.action === 'expect') {
    const amount =
      args.amount == null ? -row.amount : toCents(args.amount, 'amount');
    if (amount <= 0 || amount > -row.amount) {
      throw new AiToolError(
        `The refund is between 0 and ${toAmount(-row.amount)}, what was paid.`,
      );
    }
    const summary = `Waiting for ${accountMoney(context, account, amount)} back from ${what}`;
    const done = await change({ summary, accounts: [account.id] }, () =>
      expectRefund({ transactionId: row.id, amount }),
    );
    return { change: done, result: { done: summary } };
  }

  if (args.action === 'stop') {
    if (!known.some(status => status.purchase.id === row.id)) {
      throw new AiToolError('No refund is expected for that purchase.');
    }
    const summary = `Stopped waiting for money back from ${what}`;
    const done = await change({ summary, accounts: [account.id] }, () =>
      stopRefund({ purchaseId: row.id }),
    );
    return { change: done, result: { done: summary } };
  }

  const refund = await getLoaded(context, args.refund ?? '');
  if (refund.row.amount <= 0 || refund.transferAccount) {
    throw new AiToolError(
      'The refund must be money that came in, and not a transfer.',
    );
  }
  if (
    known.some(({ refunds }) => refunds.some(({ id }) => id === refund.row.id))
  ) {
    throw new AiToolError('That money is linked to a purchase already.');
  }
  const summary = `Linked ${accountMoney(context, findAccount(context, refund.row.account), refund.row.amount)} back to ${what}`;
  const done = await change(
    { summary, accounts: [account.id, refund.row.account] },
    () => linkRefund({ purchaseId: row.id, refundId: refund.row.id }),
  );
  return {
    change: done,
    result: {
      done: summary,
      ...(await leftToAssign()),
      transactions: await describeTransactions(context, [
        refund.split[0].id,
        purchase.split[0].id,
      ]),
    },
  };
}

export type AddPayInNArgs = {
  shop: string;
  provider: string;
  total: number;
  times: number;
  every: PayInNEvery;
  category?: string;
  paid_transactions?: string[];
  account?: string;
  first_date?: string;
};

export async function addPayInN(context: AiContext, args: AddPayInNArgs) {
  const ids = args.paid_transactions ?? [];
  const touched: string[] = [];
  for (const id of ids) {
    const { row } = await getLoaded(context, id);
    touched.push(row.account);
  }
  if (ids.length === 0 && !args.account) {
    throw new AiToolError(
      'Send paid_transactions (the payments made so far), or the account it is paid from when the first payment is not there yet.',
    );
  }
  if (ids.length > 0 && (args.account || args.first_date)) {
    throw new AiToolError(
      'With paid_transactions, the account and the date come from those.',
    );
  }
  const account = args.account ? findAccount(context, args.account) : null;
  if (account) checkMayMove(account, null);
  if (account?.offbudget) {
    throw new AiToolError('Pay in N is paid from an account in the budget.');
  }
  if (args.first_date && args.first_date > monthUtils.currentDay()) {
    throw new AiToolError(
      'The first payment is made when you buy, so first_date is today or earlier.',
    );
  }
  const category = args.category
    ? findExpenseCategory(context, args.category)
    : null;
  const total = toCents(args.total, 'total');
  const summary = `Added ${args.shop.trim()} as Pay in ${args.times}, ${money(total, context.currency)} in all`;
  let id = '';
  const done = await change(
    { summary, accounts: [...touched, ...(account ? [account.id] : [])] },
    () =>
      inWords(async () => {
        id = await createPayInNPlan({
          shop: args.shop,
          provider: args.provider,
          total,
          count: args.times,
          every: args.every,
          category: category?.id ?? null,
          ...(ids.length > 0
            ? { transactionIds: ids }
            : { bankAccount: account?.id, date: args.first_date }),
        });
      }),
  );
  return {
    change: done,
    result: {
      done: summary,
      ...(await leftToAssign()),
      plan: await describePlan(id),
    },
  };
}

async function describePlan(id: string) {
  const status = (await listPayInNPlans()).find(plan => plan.id === id);
  return status
    ? compact({
        id,
        shop: status.plan.shop,
        paid: `${status.paidCount} of ${status.plan.count}`,
        left_to_pay: toAmount(status.leftAmount),
        next_date: status.nextDate,
        next_amount:
          status.nextAmount == null ? null : toAmount(status.nextAmount),
      })
    : { id, paid: 'all' };
}

export type PayPayInNArgs = {
  plans: string[];
  transaction?: string;
  pays?: 'next' | 'all';
};

export async function payPayInN(context: AiContext, args: PayPayInNArgs) {
  const open = (await listPayInNPlans())
    .filter(({ plan }) => !context.accounts.get(plan.bankAccount)?.isHidden)
    .map(status => ({ ...status, name: status.plan.shop }));
  const plans = args.plans.map(wanted =>
    find(
      open,
      wanted,
      'Pay in N plans',
      ({ plan }) => `${toAmount(plan.total)}, from ${plan.dates[0]}`,
    ),
  );
  if (new Set(plans.map(({ id }) => id)).size < plans.length) {
    throw new AiToolError('A plan is in this call twice.');
  }
  if (Boolean(args.transaction) === Boolean(args.pays)) {
    throw new AiToolError(
      'Send the transaction that paid it, or pays when it still has to be added: the next instalment, or all that is left.',
    );
  }
  const names = plans.map(({ name }) => name).join(', ');
  const paidBy = args.transaction
    ? (await getLoaded(context, args.transaction)).row
    : null;
  for (const { plan, name } of plans) {
    const account = context.accounts.get(plan.bankAccount);
    if (!paidBy && account?.account_sync_source) {
      throw new AiToolError(
        `${name} is paid from "${account.name}", which follows a bank, so the payment arrives by itself. Look for it with list_transactions and send its id.`,
      );
    }
  }
  const summary = paidBy
    ? `Counted a payment of ${toAmount(-paidBy.amount)} towards ${names} (Pay in N)`
    : args.pays === 'all'
      ? `Paid off ${names} (Pay in N)`
      : `Paid the next instalment of ${names} (Pay in N)`;
  const done = await change(
    { summary, accounts: plans.map(({ plan }) => plan.bankAccount) },
    () =>
      inWords(async () => {
        if (paidBy) {
          await addPaymentToPayInNPlans({
            ids: plans.map(({ id }) => id),
            transactionId: paidBy.id,
          });
          return;
        }
        for (const { id } of plans) {
          await (args.pays === 'all'
            ? payOffPayInN({ id })
            : payNextPayInN({ id }));
        }
      }),
  );
  const after = [];
  for (const { id } of plans) after.push(await describePlan(id));
  return {
    change: done,
    result: { done: summary, ...(await leftToAssign()), plans: after },
  };
}
