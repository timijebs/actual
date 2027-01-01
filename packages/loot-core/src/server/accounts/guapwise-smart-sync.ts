/**
 * GuapWise: what happens to bank entries besides adding them. Before they are
 * added, the payee is recognised; afterwards, open bills get their payment,
 * the two halves of transfers are linked and categories are filled in from
 * what was chosen before. Rules and the user's own choices always win.
 */
import { aqlQuery } from '#server/aql';
import { accountCurrencies } from '#server/budget/guapwise-exchange';
import * as db from '#server/db';
import { setNextDate, updateSchedule } from '#server/schedules/app';
import { batchUpdateTransactions } from '#server/transactions';
import { runRules } from '#server/transactions/transaction-rules';
import {
  byFitToBill,
  guessCategory,
  guessPayee,
  guessTransferAccount,
  isForDate,
  matchBills,
  matchTransfers,
} from '#shared/guapwise-smart-sync';
import type { OpenBill, PastEntry } from '#shared/guapwise-smart-sync';
import * as monthUtils from '#shared/months';
import { q } from '#shared/query';
import {
  extractScheduleConds,
  getHasTransactionsQuery,
  getNextDateAfter,
} from '#shared/schedules';
import type { ScheduleEntity, TransactionEntity } from '#types/models';

/** What was done with the entries of one sync, besides adding them. */
export type SmartSyncResult = {
  bills: number;
  transfers: number;
  categories: number;
};

const PAST_DAYS = 400;

type Entry = PastEntry & {
  notes: string | null;
  isSplit: boolean;
  isChild: boolean;
  isFromBank: boolean;
  isStartingBalance: boolean;
  offbudget: boolean;
  /** The payee does not want its categories learned. */
  isUnlearned: boolean;
};

/** The entries of the last year or so, newest first. */
async function loadEntries(): Promise<Entry[]> {
  const rows = await db.all<{
    id: string;
    date: number;
    account: string;
    amount: number;
    payee: string | null;
    payee_name: string | null;
    transfer_acct: string | null;
    learn_categories: number | null;
    imported_payee: string | null;
    imported_id: string | null;
    category: string | null;
    schedule: string | null;
    notes: string | null;
    is_parent: number;
    is_child: number;
    starting_balance_flag: number | null;
    offbudget: number;
  }>(
    `SELECT t.id, t.date, t.account, t.amount, t.payee, p.name AS payee_name,
            p.transfer_acct, p.learn_categories, t.imported_payee,
            t.imported_id, t.category, t.schedule, t.notes, t.is_parent,
            t.is_child, t.starting_balance_flag, a.offbudget
     FROM v_transactions t
     LEFT JOIN payees p ON p.id = t.payee
     JOIN accounts a ON a.id = t.account
     WHERE t.date >= ?
     ORDER BY t.date DESC, t.sort_order DESC`,
    [db.toDateRepr(monthUtils.subDays(monthUtils.currentDay(), PAST_DAYS))],
  );
  return rows.map(row => ({
    id: row.id,
    date: db.fromDateRepr(row.date),
    account: row.account,
    amount: row.amount,
    payee: row.payee,
    payeeName: row.payee_name,
    bankName: row.imported_payee,
    category: row.category,
    schedule: row.schedule,
    transferAccount: row.transfer_acct,
    notes: row.notes,
    isSplit: row.is_parent === 1 || row.is_child === 1,
    isChild: row.is_child === 1,
    isFromBank: row.imported_id != null,
    isStartingBalance: row.starting_balance_flag === 1,
    offbudget: row.offbudget === 1,
    isUnlearned: row.learn_categories === 0,
  }));
}

/** Finds the payee of new bank entries, before rules look at them. */
export async function createPayeeFinder(accountId: string) {
  const past = (await loadEntries()).filter(entry => !entry.isSplit);
  const accounts = await db.getAccounts();
  const payees = await db.getPayees();

  return function findPayee(bankName: string, amount: number): string | null {
    // The other half is added at once, so only for accounts no bank reports
    // on. Between two linked accounts both halves come from the banks.
    const other = guessTransferAccount(bankName, amount, past);
    const otherAccount = accounts.find(
      account => account.id === other && account.id !== accountId,
    );
    if (otherAccount && !otherAccount.bank && !otherAccount.closed) {
      return payees.find(payee => payee.transfer_acct === other)?.id ?? null;
    }
    return guessPayee(bankName, amount, past);
  };
}

type Bill = { bill: OpenBill; schedule: ScheduleEntity };

async function loadOpenBills(): Promise<Bill[]> {
  const today = monthUtils.currentDay();
  const { data }: { data: ScheduleEntity[] } = await aqlQuery(
    q('schedules')
      .filter({
        completed: false,
        next_date: { $lte: monthUtils.addDays(today, 3) },
      })
      .select('*'),
  );
  const { data: paid }: { data: Array<{ schedule: string }> } = await aqlQuery(
    getHasTransactionsQuery(data),
  );
  const paidIds = new Set(paid.filter(Boolean).map(row => row.schedule));
  return describeBills(data.filter(schedule => !paidIds.has(schedule.id)));
}

async function describeBills(schedules: ScheduleEntity[]): Promise<Bill[]> {
  const payees = await db.getPayees();
  const categories = await db.getCategories();

  return schedules.flatMap(schedule => {
    if (!schedule.next_date) return [];
    const amount = schedule._amount;
    if (amount == null) return [];
    const [from, to] =
      typeof amount === 'object'
        ? [amount.num1, amount.num2]
        : [amount, amount];
    const { date: dateCond } = extractScheduleConds(schedule._conditions);
    const categoryAction = schedule._actions?.find(
      action => action.op === 'set' && action.field === 'category',
    );
    const category = categories.find(
      ({ id }) =>
        categoryAction &&
        'value' in categoryAction &&
        id === categoryAction.value,
    );
    const names = [
      payees.find(payee => payee.id === schedule._payee)?.name,
      schedule.name,
      category?.name,
    ].filter((name): name is string => !!name);
    return [
      {
        schedule,
        bill: {
          id: schedule.id,
          account: schedule._account ?? null,
          payee: schedule._payee ?? null,
          names,
          amountFrom: from,
          amountTo: to,
          dueDate: schedule.next_date,
          nextDate: dateCond
            ? getNextDateAfter(dateCond, schedule.next_date)
            : null,
          category: category?.id ?? null,
        },
      },
    ];
  });
}

/**
 * Marks open bills as paid by the bank entries that paid them, and moves the
 * bills on to their next date.
 */
async function settleBills(entries: Entry[]): Promise<number> {
  const open = await loadOpenBills();
  if (open.length === 0) return 0;

  const payments = entries.filter(
    entry =>
      entry.isFromBank &&
      entry.schedule == null &&
      entry.transferAccount == null &&
      !entry.isSplit &&
      !entry.isStartingBalance,
  );
  const matches = matchBills(
    open.map(({ bill }) => bill),
    payments,
    entries,
  );

  for (const match of matches) {
    const schedule = open.find(({ bill }) => bill.id === match.bill)?.schedule;
    const payment = payments.find(({ id }) => id === match.payment);
    if (!schedule || !payment) continue;

    // A shop that is also paid other sums keeps its own name
    const isShop = entries.some(
      entry =>
        entry.id !== payment.id &&
        entry.payee != null &&
        entry.payee === payment.payee &&
        entry.schedule !== schedule.id &&
        Math.abs(entry.amount - payment.amount) >
          Math.abs(payment.amount) * 0.02,
    );
    await payBillWith(
      schedule,
      payment,
      isShop ? payment.payee : (schedule._payee ?? payment.payee),
    );
    await moveBillOn(schedule);
  }
  return matches.length;
}

/** Puts a payment under a bill, with the category the bill has. */
async function payBillWith(
  schedule: ScheduleEntity,
  payment: Entry,
  payee: string | null,
) {
  // The bill's own rule says which category it belongs to
  const ruled: Partial<TransactionEntity> = await runRules({
    id: payment.id,
    account: payment.account,
    date: payment.date,
    amount: payment.amount,
    imported_payee: payment.bankName,
    notes: payment.notes,
    category: payment.category,
    payee,
    schedule: schedule.id,
  });
  await batchUpdateTransactions({
    updated: [
      {
        id: payment.id,
        schedule: schedule.id,
        payee,
        ...(payment.category == null &&
        payment.transferAccount == null &&
        !payment.isSplit &&
        ruled.category
          ? { category: ruled.category }
          : {}),
      },
    ],
  });
}

async function getBill(id: string): Promise<Bill> {
  const { data }: { data: ScheduleEntity[] } = await aqlQuery(
    q('schedules').filter({ id }).select('*'),
  );
  const [bill] = await describeBills(data);
  if (!bill) throw new Error('This bill is not there any more.');
  return bill;
}

/** A payment that may have paid a bill, as the list to pick from shows it. */
export type BillPaymentChoice = {
  id: string;
  date: string;
  amount: number;
  account: string;
  accountId: string;
  payee: string;
};

const CHOICE_DAYS = 45;

/**
 * The payments someone can pick from when GuapWise did not see by itself
 * that a bill was paid: around its date, the likeliest first.
 */
export async function findBillPayments({
  id,
}: {
  id: string;
}): Promise<{ dueDate: string; payments: BillPaymentChoice[] }> {
  const { bill } = await getBill(id);
  const middle = (bill.amountFrom + bill.amountTo) / 2;
  const first = monthUtils.subDays(bill.dueDate, CHOICE_DAYS);
  const last = monthUtils.addDays(bill.dueDate, CHOICE_DAYS);
  const payments = (await loadEntries())
    .filter(
      entry =>
        entry.schedule == null &&
        !entry.isStartingBalance &&
        !entry.isChild &&
        entry.amount !== 0 &&
        entry.amount < 0 === middle < 0 &&
        entry.date >= first &&
        entry.date <= last,
    )
    .sort(byFitToBill(bill));
  const accounts = new Map(
    (await db.getAccounts()).map(account => [account.id, account.name]),
  );
  return {
    dueDate: bill.dueDate,
    payments: payments.map(entry => ({
      id: entry.id,
      date: entry.date,
      amount: entry.amount,
      account: accounts.get(entry.account) ?? '',
      accountId: entry.account,
      payee:
        (entry.transferAccount && accounts.get(entry.transferAccount)) ||
        entry.payeeName ||
        entry.bankName ||
        '',
    })),
  };
}

/**
 * Puts payments the user picked under a bill. When one of them paid the date
 * the bill is waiting for, the bill moves on to its next date. Next time the
 * bank's name for it is known.
 */
export async function linkBillPayments({
  id,
  transactionIds,
  isForOpenDate = false,
}: {
  id: string;
  transactionIds: string[];
  /** The user said so; otherwise the day decides. */
  isForOpenDate?: boolean;
}): Promise<void> {
  const { schedule, bill } = await getBill(id);
  const payments = (await loadEntries()).filter(entry =>
    transactionIds.includes(entry.id),
  );
  for (const payment of payments) {
    await payBillWith(schedule, payment, payment.payee);
  }
  // Older than the entries looked through: only the link itself
  const older = transactionIds.filter(
    each => !payments.some(payment => payment.id === each),
  );
  if (older.length > 0) {
    await batchUpdateTransactions({
      updated: older.map(each => ({ id: each, schedule: id })),
    });
  }
  if (
    !schedule.completed &&
    (isForOpenDate || payments.some(payment => isForDate(bill, payment.date)))
  ) {
    await moveBillOn(schedule);
  }
}

/**
 * A paid bill stops counting as "still to come" at once, not only once its
 * date has passed.
 */
async function moveBillOn(schedule: ScheduleEntity) {
  const { date: dateCond } = extractScheduleConds(schedule._conditions);
  const isRecurring =
    typeof schedule._date === 'object' &&
    schedule._date != null &&
    'frequency' in schedule._date;

  if (!isRecurring || getNextDateAfter(dateCond, schedule.next_date) == null) {
    await updateSchedule({ schedule: { id: schedule.id, completed: true } });
    return;
  }
  // An overdue bill goes straight to its next date from today on
  const isOverdue = schedule.next_date < monthUtils.currentDay();
  await setNextDate({ id: schedule.id, ...(!isOverdue && { advance: true }) });
}

/** Links new entries to their other half in another account. */
async function linkTransfers(
  entries: Entry[],
  added: Set<string>,
): Promise<number> {
  const accounts = (await db.getAccounts()).filter(account => !account.closed);
  const accountNames = new Map(
    accounts.map(account => [account.id, account.name]),
  );
  const payees = await db.getPayees();
  const canBeHalf = (entry: Entry) =>
    entry.isFromBank &&
    entry.transferAccount == null &&
    entry.schedule == null &&
    !entry.isSplit &&
    !entry.isStartingBalance &&
    accountNames.has(entry.account);
  const halves = entries.filter(canBeHalf);
  const pairs = matchTransfers(
    halves.filter(({ id }) => added.has(id)),
    halves,
    { accountNames, currencies: accountCurrencies(), past: entries },
  );

  let count = 0;
  for (const [entryId, otherId] of pairs) {
    const other = halves.find(({ id }) => id === otherId);
    const payee = payees.find(
      ({ transfer_acct }) => transfer_acct === other?.account,
    );
    if (!other || !payee) continue;
    // Choosing the transfer payee links the bank entry that is already there
    await batchUpdateTransactions({
      updated: [{ id: entryId, payee: payee.id }],
    });
    count++;
  }
  return count;
}

async function fillCategories(
  entries: Entry[],
  added: Set<string>,
): Promise<number> {
  const categories = await db.getCategories();
  const usable = new Set(
    categories.filter(({ hidden }) => !hidden).map(({ id }) => id),
  );
  const past = entries.filter(entry => !added.has(entry.id) && !entry.isSplit);
  const updated = entries.flatMap(entry => {
    if (
      !added.has(entry.id) ||
      entry.category != null ||
      entry.transferAccount != null ||
      entry.offbudget ||
      entry.isSplit ||
      entry.isStartingBalance ||
      entry.isUnlearned
    ) {
      return [];
    }
    const category = guessCategory(entry, past);
    return category && usable.has(category) ? [{ id: entry.id, category }] : [];
  });
  if (updated.length > 0) {
    await batchUpdateTransactions({ updated });
  }
  return updated.length;
}

/** Runs after a bank sync added its entries to an account. */
export async function settleBankEntries(
  addedIds: string[],
): Promise<SmartSyncResult> {
  const added = new Set(addedIds);
  const bills = await settleBills(await loadEntries());
  if (added.size === 0) {
    return { bills, transfers: 0, categories: 0 };
  }
  const transfers = await linkTransfers(await loadEntries(), added);
  const categories = await fillCategories(await loadEntries(), added);
  return { bills, transfers, categories };
}
