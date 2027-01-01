// GuapWise: Pay in N (Pay in 3/4 purchases).
//
// A plan is made of ordinary records only, so nothing about the budget file
// becomes special. Only what is paid comes out of the budget, when it is
// paid; what is left is a real debt, so net worth stays true:
// - the purchase: the full price as a debt on an off-budget "Pay later"
//   account (no category, it does not touch the budget);
// - each payment: a transfer from the bank to "Pay later" with the plan's
//   category, so it comes out of the budget and lowers the debt (usually the
//   transaction the bank already synced, turned into that transfer);
// - one schedule for the instalments still to pay. Its rule links the
//   provider's charges from the bank (same account, about the same amount,
//   within 2 days of the due date) and turns each into such a transfer.
// The plan's details live in the synced pref `guapwise-payinn-<scheduleId>`.
import { v4 as uuidv4 } from 'uuid';

import { createPayee } from '#server/accounts/payees';
import { aqlQuery } from '#server/aql';
import { holdsOtherCurrency } from '#server/budget/guapwise-exchange';
import * as db from '#server/db';
import { runMutator } from '#server/mutators';
import { batchUpdateTransactions } from '#server/transactions';
import {
  getRuleIdFromScheduleId,
  updateRule,
} from '#server/transactions/transaction-rules';
import {
  addStep,
  canBeSamePlan,
  instalmentDates,
  laterInstalmentsRecurrence,
  PAY_IN_N_EVERY,
  PAY_IN_N_MAX,
  PAY_IN_N_MIN,
  payInNByCategory,
  payInNNote,
  readPayInNPlan,
  splitInstalments,
} from '#shared/guapwise-pay-in-n';
import type {
  PayInNEvery,
  PayInNMonth,
  PayInNPayment,
  PayInNPlan,
  PayInNPlanStatus,
} from '#shared/guapwise-pay-in-n';
import * as monthUtils from '#shared/months';
import { q } from '#shared/query';
import type { TransactionEntity } from '#types/models';

import { createSchedule, skipNextDate, updateSchedule } from './app';

const PLAN_PREF = 'guapwise-payinn-';
const ACCOUNT_TYPE_PREF = 'guapwise-account-type-';
const PAY_LATER_TYPE = 'pay-later';

export type CreatePayInNArgs = {
  /** The first payment, when the bank already synced it. */
  transactionId?: string | null;
  /**
   * For a plan already under way: every payment made so far (the first one
   * included). They all become instalments, and only the rest is scheduled.
   */
  transactionIds?: string[] | null;
  /** Without a synced payment: where and when the first one is paid. */
  bankAccount?: string | null;
  date?: string | null;
  shop: string;
  provider: string;
  /** The full price, in cents (positive). */
  total: number;
  count: number;
  every: PayInNEvery;
  category: string | null;
  /** An existing "Pay later" account; a new one is made when left out. */
  payLaterAccount?: string | null;
};

async function transferPayeeFor(accountId: string) {
  const row = await db.first<Pick<db.DbPayee, 'id'>>(
    'SELECT id FROM payees WHERE transfer_acct = ? AND tombstone = 0',
    [accountId],
  );
  if (!row) {
    throw new Error('The account has no transfer payee');
  }
  return row.id;
}

/** The off-budget account a payment is already a transfer to, if any. */
async function offBudgetTransferTarget(
  payment: TransactionEntity,
): Promise<string | null> {
  if (!payment.transfer_id) {
    return null;
  }
  const row = await db.first<{ id: string }>(
    `SELECT a.id FROM payees p JOIN accounts a ON a.id = p.transfer_acct
     WHERE p.id = ? AND a.offbudget = 1 AND a.tombstone = 0`,
    [payment.payee ?? null],
  );
  return row?.id ?? null;
}

async function savePref(id: string, value: string) {
  await db.update('preferences', { id, value });
}

/**
 * Open, off-budget accounts marked as "Pay later", and ones simply named
 * "Pay later" (such as a tracking account brought over from another
 * budgeting app).
 */
export async function getPayLaterAccounts(): Promise<
  Array<{ id: string; name: string }>
> {
  return db.all<{ id: string; name: string }>(
    `SELECT a.id, a.name FROM accounts a
       LEFT JOIN preferences p ON p.id = ('${ACCOUNT_TYPE_PREF}' || a.id)
     WHERE a.closed = 0 AND a.tombstone = 0 AND a.offbudget = 1
       AND (p.value = ? OR UNICODE_LOWER(a.name) LIKE 'pay later%')
     ORDER BY a.sort_order, a.name`,
    [PAY_LATER_TYPE],
  );
}

async function createPayLaterAccount(): Promise<string> {
  const taken = await db.first<{ id: string }>(
    `SELECT id FROM accounts
     WHERE UNICODE_LOWER(name) = 'pay later' AND closed = 0 AND tombstone = 0`,
  );
  const id: string = await db.insertAccount({
    name: taken ? 'Pay later plans' : 'Pay later',
    offbudget: 1,
    closed: 0,
  });
  await db.insertPayee({ name: '', transfer_acct: id });
  await savePref(`${ACCOUNT_TYPE_PREF}${id}`, PAY_LATER_TYPE);
  return id;
}

function validate(args: CreatePayInNArgs) {
  if (!args.shop.trim()) {
    throw new Error('A shop is required');
  }
  if (!args.provider.trim()) {
    throw new Error('A provider is required');
  }
  if (
    !Number.isInteger(args.count) ||
    args.count < PAY_IN_N_MIN ||
    args.count > PAY_IN_N_MAX
  ) {
    throw new Error('Instalments must be between 2 and 12');
  }
  if (!PAY_IN_N_EVERY.includes(args.every)) {
    throw new Error('Unknown frequency');
  }
}

export type FoundPayment = {
  id: string;
  date: string;
  amount: number;
  payee: string | null;
  /** The off-budget "Pay later" account it already goes to, if any. */
  payLaterAccount: string | null;
};

export type FoundInstalment = {
  /** Which instalment, counting the first payment as 1. */
  n: number;
  dueDate: string;
  expectedAmount: number;
  /** A payment already made that looks like this instalment. */
  match: FoundPayment | null;
};

export type FoundPlan = {
  /** The plan's first payment: the one picked, or one found before it. */
  first: FoundPayment;
  /** Which instalment the picked payment is (1 when it is the first). */
  pickedN: number;
  /**
   * Instalments 2 and after: the ones found before the picked payment, the
   * picked one, then the later ones already paid (or still to look for).
   */
  instalments: FoundInstalment[];
};

const MATCH_WINDOW_DAYS: Record<PayInNEvery, number> = {
  month: 7,
  '2-weeks': 4,
  '30-days': 7,
};

type Candidate = {
  id: string;
  date: string;
  amount: number;
  payee: string | null;
  transfer_id: string | null;
  schedule: string | null;
  notes: string | null;
};

function amountMatches(paid: number, expected: number) {
  return Math.abs(paid - expected) <= Math.max(10, Math.round(expected * 0.05));
}

/**
 * Finds the plan a payment belongs to among the payments already made.
 *
 * From the picked payment it looks back for earlier instalments (so picking
 * one in the middle of a plan finds its first payment), then forward for the
 * later ones: payments out of the same account, of about the instalment's
 * amount, about one instalment apart (paying early is common). The first
 * payment is usually the provider's charge at the bank; an old plan's later
 * payments may already be transfers to an off-budget "Pay later" account, so
 * both count. Instalments not due nor paid yet are left out.
 */
export async function findPayInNPayments(args: {
  transactionId: string;
  count: number;
  every: PayInNEvery;
  total?: number | null;
  /** False to take the picked payment as the first one. */
  lookBack?: boolean;
}): Promise<FoundPlan | null> {
  const picked = await db.getTransaction(args.transactionId);
  if (!picked || picked.amount >= 0) {
    return null;
  }
  if (
    !Number.isInteger(args.count) ||
    args.count < PAY_IN_N_MIN ||
    args.count > PAY_IN_N_MAX ||
    !PAY_IN_N_EVERY.includes(args.every)
  ) {
    return null;
  }
  const window = MATCH_WINDOW_DAYS[args.every];
  const today = monthUtils.currentDay();

  // Transfers to a "Pay later" account can be instalments, other transfers
  // can't. Once a plan's payments go to one, they all must.
  const payLaterByPayee = new Map<string, string>();
  for (const account of await getPayLaterAccounts()) {
    payLaterByPayee.set(await transferPayeeFor(account.id), account.id);
  }
  const pickedTarget = await offBudgetTransferTarget(picked);
  let target: string | null = pickedTarget;
  const toPayment = (row: Candidate): FoundPayment => ({
    id: row.id,
    date: row.date,
    amount: -row.amount,
    payee: row.payee,
    payLaterAccount: row.payee
      ? (payLaterByPayee.get(row.payee) ?? null)
      : null,
  });

  const earliest = addStep(picked.date, args.every, -args.count);
  const latest = addStep(picked.date, args.every, args.count);
  const rows = await db.all<Omit<Candidate, 'date'> & { date: number }>(
    `SELECT id, date, amount, payee, transfer_id, schedule, notes
     FROM v_transactions
     WHERE account = ? AND amount < 0 AND is_parent = 0 AND tombstone = 0
       AND date >= ? AND date <= ? AND id != ?`,
    [
      picked.account,
      db.toDateRepr(monthUtils.subDays(earliest, window)),
      db.toDateRepr(latest < today ? latest : today),
      picked.id,
    ],
  );
  // An account's own payee has no name, so transfers to "Pay later" stay in.
  const nameById = new Map(
    (
      await db.all<{ id: string; name: string | null }>(
        'SELECT id, name FROM v_payees WHERE transfer_acct IS NULL',
      )
    ).map(payee => [payee.id, payee.name]),
  );
  const nameOf = (payee: string | null | undefined) =>
    payee ? nameById.get(payee) : null;
  const usable: Candidate[] = rows
    .map(row => ({ ...row, date: db.fromDateRepr(row.date) }))
    .filter(
      row =>
        row.schedule == null &&
        !row.notes?.includes('Pay in ') &&
        canBeSamePlan(nameOf(picked.payee), nameOf(row.payee)) &&
        (row.transfer_id == null ||
          (row.payee != null && payLaterByPayee.has(row.payee))),
    );
  const used = new Set<string>();
  const fits = (row: Candidate) => {
    const rowTarget = row.payee ? payLaterByPayee.get(row.payee) : undefined;
    return !used.has(row.id) && (!rowTarget || !target || rowTarget === target);
  };
  const take = (row: Candidate) => {
    used.add(row.id);
    target =
      target ?? (row.payee ? payLaterByPayee.get(row.payee) : null) ?? null;
  };

  // Back from the picked payment: each earlier instalment about one step
  // before the next, for about the same amount.
  const earlier: Candidate[] = [];
  let next = { date: picked.date, amount: -picked.amount };
  while (args.lookBack !== false && earlier.length < args.count - 1) {
    const expectedDate = addStep(next.date, args.every, -1);
    const low = monthUtils.subDays(expectedDate, window);
    const distance = (row: Candidate) =>
      Math.abs(monthUtils.differenceInCalendarDays(row.date, expectedDate));
    const best = usable
      .filter(
        row =>
          fits(row) &&
          row.date >= low &&
          row.date < next.date &&
          amountMatches(-row.amount, next.amount),
      )
      .sort((a, b) => distance(a) - distance(b))[0];
    if (!best) {
      break;
    }
    take(best);
    earlier.unshift(best);
    next = { date: best.date, amount: -best.amount };
  }
  const pickedPayment = toPayment({
    id: picked.id,
    date: picked.date,
    amount: picked.amount,
    payee: picked.payee ?? null,
    transfer_id: picked.transfer_id ?? null,
    schedule: picked.schedule ?? null,
    notes: picked.notes ?? null,
  });
  const chain = [...earlier.map(toPayment), pickedPayment];
  const first = chain[0];
  const pickedN = chain.length;
  const firstAmount = first.amount;
  const total =
    args.total && args.total > firstAmount
      ? args.total
      : firstAmount * args.count;
  let amounts: number[];
  try {
    amounts = splitInstalments(total, args.count, firstAmount);
  } catch {
    amounts = Array.from({ length: args.count }, () => firstAmount);
  }
  const dates = instalmentDates(first.date, args.count, args.every);

  const instalments: FoundInstalment[] = chain.slice(1).map((match, i) => ({
    n: i + 2,
    dueDate: dates[i + 1],
    expectedAmount: amounts[i + 1],
    match,
  }));

  // Forward from the picked payment. Instalments are often paid early, so
  // each one is looked for from the previous payment up to a few days after
  // its due date.
  let previousDate = picked.date;
  for (let n = pickedN + 1; n <= args.count; n++) {
    const dueDate = dates[n - 1];
    if (previousDate > today) {
      break;
    }
    const expected = amounts[n - 1];
    const high = monthUtils.addDays(dueDate, window);
    const best = usable
      .filter(
        row =>
          fits(row) &&
          row.date > previousDate &&
          row.date <= high &&
          row.date <= today &&
          amountMatches(-row.amount, expected),
      )
      .sort(
        (a, b) =>
          Number(b.payee === picked.payee) - Number(a.payee === picked.payee) ||
          a.date.localeCompare(b.date),
      )[0];
    if (best) {
      take(best);
      previousDate = best.date;
    } else if (monthUtils.subDays(dueDate, window) > today) {
      // Not due yet and not paid early: nothing more to look for.
      break;
    }
    instalments.push({
      n,
      dueDate,
      expectedAmount: expected,
      match: best ? toPayment(best) : null,
    });
  }
  return { first, pickedN, instalments };
}

export async function createPayInNPlan(
  args: CreatePayInNArgs,
): Promise<string> {
  validate(args);
  const shop = args.shop.trim();
  const provider = args.provider.trim();

  let bankAccount = args.bankAccount ?? null;
  let firstDate = args.date ?? monthUtils.currentDay();
  const ids = args.transactionIds?.length
    ? [...new Set(args.transactionIds)]
    : args.transactionId
      ? [args.transactionId]
      : [];
  const paidSoFar: TransactionEntity[] = [];
  for (const id of ids) {
    const transaction = await db.getTransaction(id);
    if (!transaction) {
      throw new Error('Transaction not found');
    }
    if (transaction.amount >= 0) {
      throw new Error('The payments must be money going out');
    }
    paidSoFar.push(transaction);
  }
  // Oldest first: the first payment dates the purchase.
  paidSoFar.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const synced = paidSoFar[0] ?? null;
  if (synced) {
    if (paidSoFar.some(t => t.account !== synced.account)) {
      throw new Error('The payments must come from the same account');
    }
    bankAccount = synced.account;
    firstDate = synced.date;
  }
  if (!bankAccount) {
    throw new Error('Pick the account the instalments are paid from');
  }

  // An old plan, tracked by hand: its later payments already go to an
  // off-budget "Pay later" account, where its debt is already recorded. Its
  // first payment is usually still the provider's charge at the bank.
  const existingTargets = await Promise.all(
    paidSoFar.map(payment => offBudgetTransferTarget(payment)),
  );
  const isConversion = existingTargets.some(Boolean);
  if (
    paidSoFar.some(
      (payment, index) => payment.transfer_id && !existingTargets[index],
    )
  ) {
    throw new Error(
      'Pick payments that are not transfers, or ones that already go to "Pay later"',
    );
  }
  if (new Set(existingTargets.filter(Boolean)).size > 1) {
    throw new Error('The payments must all go to the same "Pay later" account');
  }

  const paidCount = Math.max(1, paidSoFar.length);
  const amounts = splitInstalments(
    args.total,
    args.count,
    paidSoFar.map(t => -t.amount),
  );
  const dates = instalmentDates(firstDate, args.count, args.every);

  const payLaterAccount =
    existingTargets.find(Boolean) ||
    args.payLaterAccount ||
    (await getPayLaterAccounts())[0]?.id ||
    (await createPayLaterAccount());
  if (payLaterAccount === bankAccount) {
    throw new Error('Pay from a bank account, not from "Pay later"');
  }
  if ([bankAccount, payLaterAccount].some(holdsOtherCurrency)) {
    throw new Error(
      'Pay in N only works in accounts that use the currency of the budget',
    );
  }
  await savePref(`${ACCOUNT_TYPE_PREF}${payLaterAccount}`, PAY_LATER_TYPE);
  const toPayLater = await transferPayeeFor(payLaterAccount);
  const note = payInNNote({ count: args.count, shop });

  // The purchase: the full price becomes a debt, outside the budget. An
  // old plan already has its debt recorded, so it gets no second one.
  const purchaseId = isConversion ? null : uuidv4();
  const added: TransactionEntity[] = purchaseId
    ? [
        {
          id: purchaseId,
          account: payLaterAccount,
          date: firstDate,
          amount: -args.total,
          payee: await createPayee(shop),
          notes: note,
          cleared: true,
        },
      ]
    : [];

  // The payments made so far become transfers from the bank to "Pay later".
  let firstPaymentId: string;
  const firstNote = payInNNote({ count: args.count, shop }, 1);
  if (synced) {
    firstPaymentId = synced.id;
    await batchUpdateTransactions({
      // The bank's name for a charge (e.g. "CB KLARNA 02/02") often isn't
      // used anywhere else; that's expected, so don't offer to merge it.
      detectOrphanPayees: false,
      added,
      updated: paidSoFar.map((payment, index) => {
        const paymentNote = payInNNote({ count: args.count, shop }, index + 1);
        return {
          id: payment.id,
          // An old plan's debt already counts its bank charges, so they stay
          // as they are; a new plan's payments go to "Pay later".
          ...(isConversion ? {} : { payee: toPayLater }),
          // Each payment comes out of the budget when it's made; an old
          // plan's payments keep the category they already have.
          category:
            (isConversion
              ? (payment.category ?? args.category)
              : (args.category ?? payment.category)) ?? undefined,
          notes: payment.notes
            ? `${payment.notes} · ${paymentNote}`
            : paymentNote,
        };
      }),
    });
  } else {
    firstPaymentId = uuidv4();
    added.push({
      id: firstPaymentId,
      account: bankAccount,
      date: firstDate,
      amount: -amounts[0],
      payee: toPayLater,
      category: args.category ?? undefined,
      notes: firstNote,
      cleared: false,
    });
    await batchUpdateTransactions({ added });
  }

  // One schedule for the instalments still to pay.
  const scheduleId = await createSchedule({
    schedule: {
      name: `${note} · ${firstDate}`,
      posts_transaction: false,
    },
    conditions: [
      // Banks name the provider's charges their own way (for example
      // "CB PAYPAL 23/08/26", with the date in it), so a charge is matched by
      // account, amount and date, not by its name. The amount is
      // approximate because providers round the instalments differently.
      { op: 'is', field: 'account', value: bankAccount },
      { op: 'isapprox', field: 'amount', value: -amounts[paidCount] },
      {
        op: 'isapprox',
        field: 'date',
        value: laterInstalmentsRecurrence(
          firstDate,
          args.count,
          args.every,
          paidCount,
        ),
      },
    ],
  });
  // When the provider's charge arrives from the bank, the rule links it to
  // the plan and turns it into a transfer to "Pay later".
  const ruleId = await getRuleIdFromScheduleId(scheduleId);
  if (ruleId) {
    await updateRule({
      id: ruleId,
      actions: [
        { op: 'link-schedule', value: scheduleId },
        { op: 'set', field: 'payee', value: toPayLater, type: 'id' },
        { op: 'set', field: 'notes', value: note, type: 'string' },
        ...(args.category
          ? [
              {
                op: 'set' as const,
                field: 'category',
                value: args.category,
                type: 'id' as const,
              },
            ]
          : []),
      ],
    });
  }

  // Payments after the first that were already made count towards the plan
  // the same way later charges from the bank will.
  if (paidSoFar.length > 1) {
    await batchUpdateTransactions({
      // The bank's name for a charge (e.g. "CB KLARNA 02/02") often isn't
      // used anywhere else; that's expected, so don't offer to merge it.
      detectOrphanPayees: false,
      updated: paidSoFar.slice(1).map(payment => ({
        id: payment.id,
        schedule: scheduleId,
      })),
    });
  }

  const plan: PayInNPlan = {
    version: 1,
    shop,
    provider,
    total: args.total,
    count: args.count,
    every: args.every,
    amounts,
    dates,
    bankAccount,
    payLaterAccount,
    category: args.category,
    purchaseId,
    firstPaymentId,
  };
  await savePref(`${PLAN_PREF}${scheduleId}`, JSON.stringify(plan));
  return scheduleId;
}

/** When two payments are merged, the plan follows the one that stays. */
export async function movePayInNPayment(fromId: string, toId: string) {
  const rows = await db.all<{ id: string; value: string | null }>(
    `SELECT id, value FROM preferences WHERE id LIKE '${PLAN_PREF}%'`,
  );
  for (const row of rows) {
    const plan = readPayInNPlan(row.value);
    if (plan && [plan.firstPaymentId, plan.purchaseId].includes(fromId)) {
      const moved = (id: string | null) => (id === fromId ? toId : id);
      await savePref(
        row.id,
        JSON.stringify({
          ...plan,
          firstPaymentId: moved(plan.firstPaymentId),
          purchaseId: moved(plan.purchaseId),
        }),
      );
    }
  }
}

async function planStatus(
  id: string,
  plan: PayInNPlan,
): Promise<PayInNPlanStatus | null> {
  const { data } = await aqlQuery(
    q('schedules').filter({ id }).select(['id', 'next_date', 'completed']),
  );
  const schedule = (
    data as Array<{ next_date: string | null; completed: boolean }>
  )[0];
  if (!schedule) {
    return null;
  }
  const paid = await db.all<{ amount: number }>(
    `SELECT amount FROM v_transactions
     WHERE schedule = ? AND account = ? AND is_parent = 0`,
    [id, plan.bankAccount],
  );
  const laterPaid = paid.reduce((sum, row) => sum - row.amount, 0);
  const paidAmount = Math.min(plan.total, plan.amounts[0] + laterPaid);
  // Providers round instalments their own way, so a few cents either way
  // still count as paid.
  const tolerance = plan.count;
  const leftAmount = Math.max(0, plan.total - paidAmount);
  // Only the payments decide: when a payment is deleted, the plan opens
  // again even though its schedule was closed.
  const completed = leftAmount <= tolerance;
  // Instalments covered by what's been paid: one payment can cover several
  // (paying early) or the whole rest.
  const paidCount = completed
    ? plan.count
    : Math.max(1, instalmentsCovered(plan.amounts, paidAmount + tolerance));

  return {
    id,
    plan,
    paidCount,
    paidAmount,
    leftAmount,
    nextDate: completed
      ? null
      : (plan.dates[paidCount] ?? schedule.next_date ?? null),
    scheduleCompleted: !!schedule.completed,
    scheduleNextDate: schedule.next_date ?? null,
    nextAmount: completed
      ? null
      : Math.min(leftAmount, plan.amounts[paidCount] ?? leftAmount),
    completed,
  };
}

function instalmentsCovered(amounts: number[], paid: number) {
  let covered = 0;
  let sum = 0;
  for (const amount of amounts) {
    sum += amount;
    if (sum > paid) {
      break;
    }
    covered++;
  }
  return covered;
}

/**
 * Puts a plan's schedule back in step with its payments: a payment that was
 * deleted opens the plan again, with the next unpaid instalment due.
 */
async function alignSchedule(status: PayInNPlanStatus) {
  const { id, completed, scheduleCompleted, scheduleNextDate, nextDate } =
    status;
  if (completed && !scheduleCompleted) {
    await updateSchedule({ schedule: { id, completed: true } });
    return true;
  }
  if (!completed && (scheduleCompleted || scheduleNextDate !== nextDate)) {
    if (scheduleCompleted) {
      await updateSchedule({ schedule: { id, completed: false } });
    }
    const row = await db.first<{ id: string; base_next_date_ts: number }>(
      'SELECT id, base_next_date_ts FROM schedules_next_date WHERE schedule_id = ?',
      [id],
    );
    if (row && nextDate) {
      await db.update('schedules_next_date', {
        id: row.id,
        local_next_date: db.toDateRepr(nextDate),
        local_next_date_ts: row.base_next_date_ts,
      });
    }
    return true;
  }
  return false;
}

/** Every plan that still has instalments to pay. */
export async function listPayInNPlans(): Promise<PayInNPlanStatus[]> {
  const rows = await db.all<{ id: string; value: string | null }>(
    `SELECT id, value FROM preferences WHERE id LIKE '${PLAN_PREF}%'`,
  );
  const plans: PayInNPlanStatus[] = [];
  const outOfStep: PayInNPlanStatus[] = [];
  for (const row of rows) {
    const plan = readPayInNPlan(row.value);
    if (!plan) {
      continue;
    }
    const status = await planStatus(row.id.slice(PLAN_PREF.length), plan);
    if (!status) {
      continue;
    }
    if (
      status.completed !== status.scheduleCompleted ||
      (!status.completed && status.scheduleNextDate !== status.nextDate)
    ) {
      outOfStep.push(status);
    }
    if (!status.completed) {
      plans.push(status);
    }
  }
  if (outOfStep.length > 0) {
    await runMutator(async () => {
      for (const status of outOfStep) {
        await alignSchedule(status);
      }
    });
  }
  return plans.sort((a, b) =>
    (a.nextDate ?? '').localeCompare(b.nextDate ?? ''),
  );
}

/** Every plan's schedule id, finished plans included. */
export async function getPayInNPlanIds(): Promise<Set<string>> {
  const rows = await db.all<{ id: string }>(
    `SELECT id FROM preferences WHERE id LIKE '${PLAN_PREF}%'`,
  );
  return new Set(rows.map(row => row.id.slice(PLAN_PREF.length)));
}

/**
 * What Pay in N costs each category in `month`: the instalments paid in it
 * and the ones due in it that are still to pay. The Budget counts them like
 * scheduled bills, so they are left out of the plans' schedules there.
 */
export async function getPayInNMonth({ month }: { month: string }): Promise<{
  byCategory: Record<string, PayInNMonth>;
  /** Every plan, finished ones included, by its schedule id. */
  plans: Record<
    string,
    Pick<
      PayInNPlan,
      | 'shop'
      | 'provider'
      | 'count'
      | 'dates'
      | 'payLaterAccount'
      | 'bankAccount'
    >
  >;
}> {
  const rows = await db.all<{ id: string; value: string | null }>(
    `SELECT id, value FROM preferences WHERE id LIKE '${PLAN_PREF}%'`,
  );
  const statuses: PayInNPlanStatus[] = [];
  const payments: PayInNPayment[] = [];
  const plans: Awaited<ReturnType<typeof getPayInNMonth>>['plans'] = {};
  const start = db.toDateRepr(monthUtils.firstDayOfMonth(month));
  const end = db.toDateRepr(monthUtils.lastDayOfMonth(month));
  for (const row of rows) {
    const id = row.id.slice(PLAN_PREF.length);
    const plan = readPayInNPlan(row.value);
    if (!plan) continue;
    plans[id] = {
      shop: plan.shop,
      provider: plan.provider,
      count: plan.count,
      dates: plan.dates,
      payLaterAccount: plan.payLaterAccount,
      bankAccount: plan.bankAccount,
    };
    const status = await planStatus(id, plan);
    if (!status) continue;
    statuses.push(status);
    const paid = await db.all<{ date: number; amount: number }>(
      `SELECT date, amount FROM v_transactions
       WHERE account = ? AND is_parent = 0 AND date >= ? AND date <= ?
         AND (schedule = ? OR id = ?)`,
      [plan.bankAccount, start, end, id, plan.firstPaymentId],
    );
    for (const payment of paid) {
      if (payment.amount >= 0) continue;
      payments.push({
        planId: id,
        date: db.fromDateRepr(payment.date),
        amount: -payment.amount,
      });
    }
  }
  const byCategory = payInNByCategory(
    statuses,
    payments,
    month,
    monthUtils.currentDay(),
  );
  return { byCategory: Object.fromEntries(byCategory), plans };
}

async function loadOpenPlan(id: string) {
  const row = await db.first<{ value: string | null }>(
    'SELECT value FROM preferences WHERE id = ?',
    [`${PLAN_PREF}${id}`],
  );
  const plan = readPayInNPlan(row?.value);
  const status = plan ? await planStatus(id, plan) : null;
  if (!plan || !status) {
    throw new Error('Plan not found');
  }
  if (status.completed) {
    throw new Error('This plan is already paid off');
  }
  return status;
}

async function recordPayment(
  status: PayInNPlanStatus,
  amount: number,
  notes: string,
) {
  const { plan, id } = status;
  await batchUpdateTransactions({
    added: [
      {
        id: uuidv4(),
        account: plan.bankAccount,
        date: monthUtils.currentDay(),
        amount: -amount,
        payee: await transferPayeeFor(plan.payLaterAccount),
        category: plan.category ?? undefined,
        notes,
        schedule: id,
        cleared: false,
      },
    ],
  });
}

/**
 * Pays the next instalment today. The ones after it keep their dates, so a
 * 3 Jan payment made on 20 Dec leaves 3 Feb unchanged.
 */
export async function payNextPayInN({ id }: { id: string }) {
  const status = await loadOpenPlan(id);
  const amount = status.nextAmount ?? status.leftAmount;
  await recordPayment(
    status,
    amount,
    payInNNote(status.plan, status.paidCount + 1),
  );
  if (status.paidCount + 1 >= status.plan.count) {
    await updateSchedule({ schedule: { id, completed: true } });
  } else {
    await skipNextDate({ id });
  }
}

/**
 * Adds a payment from the bank to a plan by hand, for a provider charge that
 * didn't link by itself (for example one that arrived several days late).
 */
export async function addPaymentToPayInN({
  id,
  transactionId,
}: {
  id: string;
  transactionId: string;
}) {
  const status = await loadOpenPlan(id);
  const { plan } = status;
  const payment = await db.getTransaction(transactionId);
  if (!payment || payment.amount >= 0) {
    throw new Error('Pick a payment going out');
  }
  if (payment.transfer_id || payment.schedule) {
    throw new Error('This payment already belongs somewhere else');
  }
  if (payment.account !== plan.bankAccount) {
    throw new Error('The plan is paid from another account');
  }
  // A payment made early can be the next instalment, several, or the rest.
  const paid = -payment.amount;
  const paysOff = paid + plan.count >= status.leftAmount;
  const covered = paysOff
    ? plan.count - status.paidCount
    : Math.max(
        1,
        instalmentsCovered(
          plan.amounts.slice(status.paidCount),
          paid + plan.count,
        ),
      );
  const first = status.paidCount + 1;
  const last = status.paidCount + covered;
  await batchUpdateTransactions({
    // The bank's name for a charge (e.g. "CB KLARNA 02/02") often isn't
    // used anywhere else; that's expected, so don't offer to merge it.
    detectOrphanPayees: false,
    updated: [
      {
        id: payment.id,
        payee: await transferPayeeFor(plan.payLaterAccount),
        category: plan.category ?? payment.category ?? undefined,
        notes: paysOff
          ? `${payInNNote(plan)} · paid off`
          : last > first
            ? `${payInNNote(plan)} · ${first}-${last}/${plan.count}`
            : payInNNote(plan, first),
        schedule: id,
      },
    ],
  });
  if (paysOff || last >= plan.count) {
    await updateSchedule({ schedule: { id, completed: true } });
  } else {
    for (let i = 0; i < covered; i++) {
      await skipNextDate({ id });
    }
  }
}

/**
 * One payment from the bank that pays several plans at once (for example
 * the rest of two Klarna plans in one go). The payment is split, one part
 * per plan: each plan gets what it has left, in the order given, and the
 * last one gets whatever remains.
 */
export async function addPaymentToPayInNPlans({
  ids,
  transactionId,
}: {
  ids: string[];
  transactionId: string;
}) {
  if (ids.length === 1) {
    return addPaymentToPayInN({ id: ids[0], transactionId });
  }
  if (ids.length === 0) {
    throw new Error('Pick the plans this payment pays');
  }
  const payment = await db.getTransaction(transactionId);
  if (!payment || payment.amount >= 0) {
    throw new Error('Pick a payment going out');
  }
  if (payment.transfer_id || payment.schedule || payment.is_parent) {
    throw new Error('This payment already belongs somewhere else');
  }
  const statuses: PayInNPlanStatus[] = [];
  for (const id of ids) {
    const status = await loadOpenPlan(id);
    if (status.plan.bankAccount !== payment.account) {
      throw new Error('The plan is paid from another account');
    }
    statuses.push(status);
  }

  // Each plan first gets its next instalment (or a fair part of it when the
  // payment is smaller than all of them together); anything above that pays
  // the plans off in the order they were picked.
  const paid = -payment.amount;
  const nextOf = (status: PayInNPlanStatus) =>
    Math.min(status.leftAmount, status.nextAmount ?? status.leftAmount);
  const nextTotal = statuses.reduce((sum, status) => sum + nextOf(status), 0);
  const shares = statuses.map(status =>
    paid >= nextTotal
      ? nextOf(status)
      : Math.round((paid * nextOf(status)) / Math.max(1, nextTotal)),
  );
  let left = paid - shares.reduce((sum, share) => sum + share, 0);
  if (left > 0) {
    statuses.forEach((status, index) => {
      const room = status.leftAmount - shares[index];
      const extra = Math.max(0, Math.min(left, room));
      shares[index] += extra;
      left -= extra;
    });
  }
  // Rounding (or paying a little more than owed) lands on the last plan.
  shares[shares.length - 1] += left;
  const parts = statuses.map((status, index) => ({
    status,
    share: shares[index],
  }));
  if (parts.some(part => part.share <= 0)) {
    throw new Error(
      'This payment is smaller than the plans need. Pick fewer plans.',
    );
  }

  const children: TransactionEntity[] = [];
  for (const { status, share } of parts) {
    const { plan, id } = status;
    const paysOff = share + plan.count >= status.leftAmount;
    const covered = paysOff
      ? plan.count - status.paidCount
      : Math.max(
          1,
          instalmentsCovered(
            plan.amounts.slice(status.paidCount),
            share + plan.count,
          ),
        );
    const first = status.paidCount + 1;
    const last = status.paidCount + covered;
    children.push({
      id: uuidv4(),
      account: payment.account,
      date: payment.date,
      amount: -share,
      payee: await transferPayeeFor(plan.payLaterAccount),
      category: plan.category ?? undefined,
      notes: paysOff
        ? `${payInNNote(plan)} · paid off`
        : last > first
          ? `${payInNNote(plan)} · ${first}-${last}/${plan.count}`
          : payInNNote(plan, first),
      schedule: id,
      cleared: payment.cleared,
      parent_id: payment.id,
      is_child: true,
    } as TransactionEntity);
  }

  await batchUpdateTransactions({
    detectOrphanPayees: false,
    updated: [{ id: payment.id, is_parent: true, category: undefined }],
    added: children,
  });

  for (const { status, share } of parts) {
    const { plan, id } = status;
    if (share + plan.count >= status.leftAmount) {
      await updateSchedule({ schedule: { id, completed: true } });
    } else {
      const covered = Math.max(
        1,
        instalmentsCovered(
          plan.amounts.slice(status.paidCount),
          share + plan.count,
        ),
      );
      for (let i = 0; i < covered; i++) {
        await skipNextDate({ id });
      }
    }
  }
}

/** Pays everything that is left today and closes the plan. */
export async function payOffPayInN({ id }: { id: string }) {
  const status = await loadOpenPlan(id);
  await recordPayment(
    status,
    status.leftAmount,
    `${payInNNote(status.plan)} · paid off`,
  );
  await updateSchedule({ schedule: { id, completed: true } });
}
