// GuapWise: Pay in N (Pay in 3/4 purchases).
//
// A plan is made of ordinary records only, so nothing about the budget file
// becomes special:
// - the purchase: the full price, spent from an on-budget "Pay later"
//   account with the shop's category (it counts in the budget on buy day);
// - the first payment: a transfer from the bank to "Pay later" (usually the
//   transaction the bank already synced, turned into that transfer);
// - one schedule for the later instalments. Its rule links the provider's
//   charges from the bank (for example "Klarna", same amount, around the due
//   date) and turns each into a transfer to "Pay later".
// The plan's details live in the synced pref `guapwise-payinn-<scheduleId>`.
import { v4 as uuidv4 } from 'uuid';

import { createPayee } from '#server/accounts/payees';
import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { batchUpdateTransactions } from '#server/transactions';
import {
  getRuleIdFromScheduleId,
  updateRule,
} from '#server/transactions/transaction-rules';
import {
  instalmentDates,
  laterInstalmentsRecurrence,
  PAY_IN_N_EVERY,
  PAY_IN_N_MAX,
  PAY_IN_N_MIN,
  payInNNote,
  readPayInNPlan,
  splitInstalments,
} from '#shared/guapwise-pay-in-n';
import type {
  PayInNEvery,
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

async function savePref(id: string, value: string) {
  await db.update('preferences', { id, value });
}

/** Open, on-budget accounts marked as "Pay later". */
export async function getPayLaterAccounts(): Promise<
  Array<{ id: string; name: string }>
> {
  return db.all<{ id: string; name: string }>(
    `SELECT a.id, a.name FROM accounts a
       JOIN preferences p ON p.id = ('${ACCOUNT_TYPE_PREF}' || a.id)
     WHERE p.value = ? AND a.closed = 0 AND a.tombstone = 0 AND a.offbudget = 0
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
    offbudget: 0,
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

export async function createPayInNPlan(
  args: CreatePayInNArgs,
): Promise<string> {
  validate(args);
  const shop = args.shop.trim();
  const provider = args.provider.trim();

  let bankAccount = args.bankAccount ?? null;
  let firstDate = args.date ?? monthUtils.currentDay();
  let firstAmount: number | undefined;
  const synced = args.transactionId
    ? await db.getTransaction(args.transactionId)
    : null;
  if (args.transactionId && !synced) {
    throw new Error('Transaction not found');
  }
  if (synced) {
    if (synced.amount >= 0) {
      throw new Error('The first payment must be money going out');
    }
    bankAccount = synced.account;
    firstDate = synced.date;
    firstAmount = -synced.amount;
  }
  if (!bankAccount) {
    throw new Error('Pick the account the instalments are paid from');
  }

  const amounts = splitInstalments(args.total, args.count, firstAmount);
  const dates = instalmentDates(firstDate, args.count, args.every);

  const payLaterAccount =
    args.payLaterAccount ||
    (await getPayLaterAccounts())[0]?.id ||
    (await createPayLaterAccount());
  if (payLaterAccount === bankAccount) {
    throw new Error('Pay from a bank account, not from "Pay later"');
  }
  const toPayLater = await transferPayeeFor(payLaterAccount);
  const shopPayee = await createPayee(shop);
  const providerPayee = await createPayee(provider);
  const note = payInNNote({ count: args.count, shop });

  // The purchase: the full price counts in the budget today.
  const purchaseId = uuidv4();
  const added: TransactionEntity[] = [
    {
      id: purchaseId,
      account: payLaterAccount,
      date: firstDate,
      amount: -args.total,
      payee: shopPayee,
      category: args.category ?? undefined,
      notes: note,
      cleared: true,
    },
  ];

  // The first payment becomes a transfer from the bank to "Pay later".
  let firstPaymentId: string;
  const firstNote = payInNNote({ count: args.count, shop }, 1);
  if (synced) {
    firstPaymentId = synced.id;
    await batchUpdateTransactions({
      added,
      updated: [
        {
          id: synced.id,
          payee: toPayLater,
          notes: synced.notes ? `${synced.notes} · ${firstNote}` : firstNote,
        },
      ],
    });
  } else {
    firstPaymentId = uuidv4();
    added.push({
      id: firstPaymentId,
      account: bankAccount,
      date: firstDate,
      amount: -amounts[0],
      payee: toPayLater,
      notes: firstNote,
      cleared: false,
    });
    await batchUpdateTransactions({ added });
  }

  // One schedule for the later instalments.
  const scheduleId = await createSchedule({
    schedule: {
      name: `${note} · ${firstDate}`,
      posts_transaction: false,
    },
    conditions: [
      { op: 'is', field: 'account', value: bankAccount },
      { op: 'is', field: 'payee', value: providerPayee },
      { op: 'is', field: 'amount', value: -amounts[1] },
      {
        op: 'isapprox',
        field: 'date',
        value: laterInstalmentsRecurrence(firstDate, args.count, args.every),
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
      ],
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
  const leftAmount = Math.max(0, plan.total - paidAmount);
  const completed = !!schedule.completed || leftAmount === 0;
  const paidCount = completed
    ? plan.count
    : Math.min(plan.count, 1 + paid.length);

  return {
    id,
    plan,
    paidCount,
    paidAmount,
    leftAmount,
    nextDate:
      completed || schedule.next_date == null ? null : schedule.next_date,
    nextAmount: completed
      ? null
      : Math.min(leftAmount, plan.amounts[paidCount] ?? leftAmount),
    completed,
  };
}

/** Every plan that still has instalments to pay. */
export async function listPayInNPlans(): Promise<PayInNPlanStatus[]> {
  const rows = await db.all<{ id: string; value: string | null }>(
    `SELECT id, value FROM preferences WHERE id LIKE '${PLAN_PREF}%'`,
  );
  const plans: PayInNPlanStatus[] = [];
  for (const row of rows) {
    const plan = readPayInNPlan(row.value);
    if (!plan) {
      continue;
    }
    const status = await planStatus(row.id.slice(PLAN_PREF.length), plan);
    if (status && !status.completed) {
      plans.push(status);
    }
  }
  return plans.sort((a, b) =>
    (a.nextDate ?? '').localeCompare(b.nextDate ?? ''),
  );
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
