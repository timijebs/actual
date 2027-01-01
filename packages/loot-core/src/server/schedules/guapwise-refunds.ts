// GuapWise: refunds. See shared/guapwise-refunds.ts for the idea.
//
// Everything stays an ordinary transaction: the purchase keeps its category
// (it was spent), and the refund, once linked, gets the same category, so
// the money goes back where it came from. Only the link and the amount
// expected are kept on the side, in the synced pref
// `guapwise-refund-<purchaseId>`.
import { v4 as uuidv4 } from 'uuid';

import { holdsOtherCurrency } from '#server/budget/guapwise-exchange';
import * as db from '#server/db';
import { batchUpdateTransactions } from '#server/transactions';
import {
  looksLikeRefund,
  namesMatch,
  purchaseMark,
  readRefundRecord,
  REFUND_PREF,
  refundScore,
  splitRefundMark,
  tagsIn,
  withoutTag,
  withRefundMark,
} from '#shared/guapwise-refunds';
import type { RefundMark, RefundRecord } from '#shared/guapwise-refunds';
import * as monthUtils from '#shared/months';
import type { TransactionEntity } from '#types/models';

/** How long after a purchase GuapWise looks for its refund. */
const WINDOW_DAYS = 180;

export type RefundTransaction = {
  id: string;
  date: string;
  account: string;
  /** In cents: negative for the purchase, positive for a refund. */
  amount: number;
  payeeName: string | null;
  category: string | null;
  notes: string | null;
};

export type RefundCandidate = RefundTransaction & { score: number };

export type RefundStatus = {
  purchase: RefundTransaction;
  /** Tracked by GuapWise (otherwise this is only what it could track). */
  isTracked: boolean;
  expected: number;
  refunded: number;
  left: number;
  mark: RefundMark;
  refunds: RefundTransaction[];
  /** Inflows that look like the refund still to come, best first. */
  candidates: RefundCandidate[];
  daysWaiting: number;
};

/** A purchase an inflow could be the refund for. */
export type RefundOption = {
  purchase: RefundTransaction;
  isTracked: boolean;
  left: number;
  score: number;
};

export type RefundInfo =
  | { kind: 'purchase'; status: RefundStatus }
  | {
      kind: 'refund';
      refund: RefundTransaction;
      /** The purchase it's linked to, if it is. */
      status: RefundStatus | null;
      options: RefundOption[];
    };

export type RefundTag = { tag: string; outflows: number; inflows: number };

/** The tags that most look like "refund due" and "refunded". */
export type RefundTagPair = { dueTag: string; doneTag: string | null };

export type RefundList = {
  open: RefundStatus[];
  /** The latest purchases whose money came back. */
  done: RefundStatus[];
  hasRecords: boolean;
  /** Tags used in notes, to bring refunds over from (before any record). */
  tags: RefundTag[];
  suggestedTags: RefundTagPair | null;
};

type Row = {
  id: string;
  date: number;
  account: string;
  amount: number;
  payee: string | null;
  payee_name: string | null;
  category: string | null;
  notes: string | null;
  imported_payee: string | null;
  transfer_id: string | null;
  is_parent: number;
  is_child: number;
  offbudget: number;
};

const SELECT_ROWS = `
  SELECT t.id, t.date, t.account, t.amount, t.payee, p.name AS payee_name,
         t.category, t.notes, t.imported_payee, t.transfer_id, t.is_parent,
         t.is_child,
         a.offbudget
  FROM v_transactions t
  LEFT JOIN payees p ON p.id = t.payee
  JOIN accounts a ON a.id = t.account
  WHERE t.tombstone = 0 AND a.tombstone = 0`;

function toTransaction(row: Row): RefundTransaction {
  return {
    id: row.id,
    date: db.fromDateRepr(row.date),
    account: row.account,
    amount: row.amount,
    payeeName: row.payee_name ?? row.imported_payee,
    category: row.category,
    notes: row.notes,
  };
}

async function rowsById(ids: string[]): Promise<Map<string, Row>> {
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await db.all<Row>(
    `${SELECT_ROWS} AND t.id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );
  return new Map(rows.map(row => [row.id, row]));
}

async function rowById(id: string) {
  return (await rowsById([id])).get(id) ?? null;
}

async function loadRecords(): Promise<Map<string, RefundRecord>> {
  const rows = await db.all<{ id: string; value: string | null }>(
    `SELECT id, value FROM preferences WHERE id LIKE '${REFUND_PREF}%'`,
  );
  const records = new Map<string, RefundRecord>();
  for (const row of rows) {
    const record = readRefundRecord(row.value);
    if (record) {
      records.set(row.id.slice(REFUND_PREF.length), record);
    }
  }
  return records;
}

async function saveRecord(purchaseId: string, record: RefundRecord | null) {
  await db.update('preferences', {
    id: `${REFUND_PREF}${purchaseId}`,
    value: record ? JSON.stringify(record) : '',
  });
}

function linkedIds(records: Map<string, RefundRecord>) {
  return new Set([...records.values()].flatMap(r => r.refundIds));
}

function isPurchase(row: Row | null): row is Row {
  return !!row && row.amount < 0 && row.transfer_id == null;
}

function isInflow(row: Row | null): row is Row {
  return !!row && row.amount > 0 && row.transfer_id == null;
}

function scoreFor(purchase: Row, inflow: Row, left: number) {
  return refundScore({
    left,
    amount: inflow.amount,
    isSameAccount: inflow.account === purchase.account,
    isSamePayee:
      (inflow.payee != null && inflow.payee === purchase.payee) ||
      namesMatch(
        [purchase.payee_name, purchase.imported_payee],
        [inflow.payee_name, inflow.imported_payee, inflow.notes],
      ),
    isSameCategory:
      inflow.category != null && inflow.category === purchase.category,
    isUncategorized: inflow.category == null && !inflow.offbudget,
    hasRefundWords:
      looksLikeRefund(inflow.payee_name) ||
      looksLikeRefund(inflow.imported_payee) ||
      looksLikeRefund(inflow.notes),
    daysAfter: monthUtils.differenceInCalendarDays(
      db.fromDateRepr(inflow.date),
      db.fromDateRepr(purchase.date),
    ),
  });
}

/** Inflows after a purchase that look like its refund, best first. */
async function candidatesFor(
  purchase: Row,
  left: number,
  taken: Set<string>,
): Promise<RefundCandidate[]> {
  if (left <= 0) {
    return [];
  }
  const from = db.fromDateRepr(purchase.date);
  const rows = await db.all<Row>(
    `${SELECT_ROWS} AND t.amount > 0 AND t.amount <= ? AND t.is_parent = 0
       AND t.transfer_id IS NULL
       AND COALESCE(t.starting_balance_flag, 0) = 0
       AND t.date >= ? AND t.date <= ?`,
    [
      left,
      db.toDateRepr(from),
      db.toDateRepr(monthUtils.addDays(from, WINDOW_DAYS)),
    ],
  );
  return rows
    .filter(row => !taken.has(row.id) && !splitRefundMark(row.notes))
    .map(row => ({
      ...toTransaction(row),
      score: scoreFor(purchase, row, left),
    }))
    .filter(candidate => candidate.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.date.localeCompare(b.date) ||
        a.id.localeCompare(b.id),
    )
    .slice(0, 3);
}

async function statusFor(
  purchase: Row,
  record: RefundRecord | null,
  taken: Set<string>,
): Promise<RefundStatus> {
  const refundRows = await rowsById(record?.refundIds ?? []);
  const refunds = (record?.refundIds ?? [])
    .map(id => refundRows.get(id))
    .filter((row): row is Row => !!row)
    .map(toTransaction);
  const refunded = refunds.reduce((sum, r) => sum + r.amount, 0);
  // More back than expected (e.g. shipping too): it's all refunded.
  const expected = Math.max(record?.amount ?? -purchase.amount, refunded);
  const left = expected - refunded;
  const transaction = toTransaction(purchase);
  return {
    purchase: transaction,
    isTracked: !!record,
    expected,
    refunded,
    left,
    mark: purchaseMark(expected, refunded),
    refunds,
    candidates: await candidatesFor(purchase, left, taken),
    daysWaiting: Math.max(
      0,
      monthUtils.differenceInCalendarDays(
        monthUtils.currentDay(),
        transaction.date,
      ),
    ),
  };
}

/** Every refund GuapWise is waiting for, and the latest ones that came. */
export async function listRefunds(): Promise<RefundList> {
  const records = await loadRecords();
  const taken = linkedIds(records);
  const purchases = await rowsById([...records.keys()]);
  const open: RefundStatus[] = [];
  const done: RefundStatus[] = [];
  for (const [id, record] of records) {
    const purchase = purchases.get(id);
    if (!isPurchase(purchase ?? null)) {
      continue;
    }
    const status = await statusFor(purchase as Row, record, taken);
    (status.left > 0 ? open : done).push(status);
  }
  open.sort((a, b) => a.purchase.date.localeCompare(b.purchase.date));
  done.sort((a, b) => b.purchase.date.localeCompare(a.purchase.date));
  const tags = records.size > 0 ? [] : await listRefundTags();
  return {
    open,
    done: done.slice(0, 5),
    hasRecords: records.size > 0,
    tags,
    suggestedTags: tags.length > 0 ? await suggestRefundTags() : null,
  };
}

/** Purchases an inflow could be the refund for, best first. */
async function optionsFor(
  inflow: Row,
  records: Map<string, RefundRecord>,
): Promise<RefundOption[]> {
  if (holdsOtherCurrency(inflow.account)) {
    return [];
  }
  const taken = linkedIds(records);
  const options: RefundOption[] = [];
  const purchases = await rowsById([...records.keys()]);
  for (const [id, record] of records) {
    const purchase = purchases.get(id) ?? null;
    if (
      !isPurchase(purchase) ||
      purchase.date > inflow.date ||
      holdsOtherCurrency(purchase.account)
    ) {
      continue;
    }
    const status = await statusFor(purchase, record, taken);
    if (status.left <= 0) {
      continue;
    }
    options.push({
      purchase: status.purchase,
      isTracked: true,
      left: status.left,
      // Every open refund is offered; the likely ones first.
      score: scoreFor(purchase, inflow, status.left) + 10,
    });
  }
  // Untracked purchases not long before: for the same amount, or bigger
  // (a part refund) when the scoring finds the shop's name.
  const date = db.fromDateRepr(inflow.date);
  const rows = await db.all<Row>(
    `${SELECT_ROWS} AND t.amount <= ? AND t.transfer_id IS NULL
       AND t.date <= ? AND t.date >= ?`,
    [
      -inflow.amount,
      inflow.date,
      db.toDateRepr(monthUtils.subDays(date, WINDOW_DAYS)),
    ],
  );
  for (const row of rows) {
    const isBigger = row.amount !== -inflow.amount;
    if (
      records.has(row.id) ||
      holdsOtherCurrency(row.account) ||
      (isBigger &&
        !namesMatch(
          [row.payee_name, row.imported_payee],
          [inflow.payee_name, inflow.imported_payee, inflow.notes],
        ))
    ) {
      continue;
    }
    options.push({
      purchase: toTransaction(row),
      isTracked: false,
      left: -row.amount,
      score: scoreFor(row, inflow, -row.amount),
    });
  }
  return options
    .filter(option => option.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.purchase.date.localeCompare(a.purchase.date) ||
        a.purchase.id.localeCompare(b.purchase.id),
    )
    .slice(0, 8);
}

/** What GuapWise knows about one transaction's refund. */
export async function getRefundInfo({
  transactionId,
}: {
  transactionId: string;
}): Promise<RefundInfo> {
  const row = await rowById(transactionId);
  if (!row || row.transfer_id != null || row.amount === 0) {
    throw new Error('Pick a purchase or money coming back');
  }
  const records = await loadRecords();
  const taken = linkedIds(records);
  if (row.amount < 0) {
    return {
      kind: 'purchase',
      status: await statusFor(row, records.get(row.id) ?? null, taken),
    };
  }
  for (const [purchaseId, record] of records) {
    if (record.refundIds.includes(row.id)) {
      const purchase = await rowById(purchaseId);
      if (isPurchase(purchase)) {
        return {
          kind: 'refund',
          refund: toTransaction(row),
          status: await statusFor(purchase, record, taken),
          options: [],
        };
      }
    }
  }
  return {
    kind: 'refund',
    refund: toTransaction(row),
    status: null,
    options: await optionsFor(row, records),
  };
}

function markUpdate(
  row: Pick<Row, 'id' | 'notes'>,
  mark: RefundMark | null,
): Partial<TransactionEntity> & { id: string } {
  return { id: row.id, notes: withRefundMark(row.notes, mark) ?? '' };
}

async function applyUpdates(
  updated: Array<Partial<TransactionEntity> & { id: string }>,
) {
  if (updated.length > 0) {
    await batchUpdateTransactions({ updated, detectOrphanPayees: false });
  }
}

async function refundedSoFar(record: RefundRecord) {
  const rows = await rowsById(record.refundIds);
  return record.refundIds.reduce(
    (sum, id) => sum + (rows.get(id)?.amount ?? 0),
    0,
  );
}

/**
 * Refunds are followed in the budget's currency only: amounts in another one
 * would be compared and added up as if they were the same money.
 */
function checkCurrency(...rows: Row[]) {
  if (rows.some(row => holdsOtherCurrency(row.account))) {
    throw new Error(
      'Refunds only work in accounts that use the currency of the budget',
    );
  }
}

/** Marks a purchase as "refund due", for all of it or part of it. */
export async function expectRefund({
  transactionId,
  amount,
}: {
  transactionId: string;
  /** In cents (positive); the whole purchase when left out. */
  amount?: number | null;
}) {
  const purchase = await rowById(transactionId);
  if (!isPurchase(purchase)) {
    throw new Error('Pick a purchase (money going out)');
  }
  checkCurrency(purchase);
  const records = await loadRecords();
  const existing = records.get(purchase.id);
  const refunded = existing ? await refundedSoFar(existing) : 0;
  const wanted = amount ?? -purchase.amount;
  if (!Number.isInteger(wanted) || wanted <= 0) {
    throw new Error('Enter what you expect back');
  }
  const record: RefundRecord = {
    version: 1,
    amount: wanted,
    refundIds: existing?.refundIds ?? [],
    isExpected: true,
  };
  await saveRecord(purchase.id, record);
  await applyUpdates([
    markUpdate(purchase, purchaseMark(record.amount, refunded)),
  ]);
}

/**
 * Splits off what others owe from a purchase you paid for everyone (a group
 * dinner: 120 paid, your share 30). The purchase becomes a split: your part,
 * and their part marked "refund due", so the money they pay back is found
 * and put back in the same category. Paying for others in full is simply a
 * refund due on the whole purchase.
 */
export async function splitOffOwed({
  transactionId,
  owed,
  who,
}: {
  transactionId: string;
  /** What the others owe, in cents (positive). */
  owed: number;
  /** Who owes it, kept as the note of their part. */
  who?: string | null;
}): Promise<{ owedId: string }> {
  const purchase = await rowById(transactionId);
  if (!isPurchase(purchase) || purchase.is_parent || purchase.is_child) {
    throw new Error('Pick one purchase that is not split yet');
  }
  if (purchase.offbudget) {
    throw new Error('Only purchases from a budget account can be split');
  }
  checkCurrency(purchase);
  const total = -purchase.amount;
  if (!Number.isInteger(owed) || owed <= 0 || owed > total) {
    throw new Error(
      'What others owe must be more than 0 and at most the total',
    );
  }
  const existing = (await loadRecords()).get(purchase.id);
  if (existing?.isExpected || (existing?.refundIds.length ?? 0) > 0) {
    throw new Error('This purchase already has a refund. Change it there.');
  }
  if (owed === total) {
    await expectRefund({ transactionId: purchase.id, amount: owed });
    return { owedId: purchase.id };
  }

  const full = await db.getTransaction(purchase.id);
  if (!full) {
    throw new Error('Transaction not found');
  }
  const child = (
    amount: number,
    notes: string | undefined,
    order: number,
  ): TransactionEntity => ({
    id: uuidv4(),
    is_child: true,
    parent_id: purchase.id,
    account: full.account,
    date: full.date,
    amount,
    category: full.category ?? undefined,
    payee: full.payee ?? null,
    notes,
    cleared: full.cleared,
    reconciled: full.reconciled,
    sort_order: order,
  });
  const mine = child(-(total - owed), full.notes ?? undefined, -1);
  const theirs = child(-owed, who?.trim() || undefined, -2);
  // A split parent's own category never counts (its lines do).
  await batchUpdateTransactions({
    added: [mine, theirs],
    updated: [{ id: purchase.id, is_parent: true }],
    detectOrphanPayees: false,
  });
  await expectRefund({ transactionId: theirs.id, amount: owed });
  return { owedId: theirs.id };
}

/**
 * Links an inflow as (part of) a purchase's refund. The refund takes the
 * purchase's category, so the money goes back where it was spent.
 */
export async function linkRefund({
  purchaseId,
  refundId,
}: {
  purchaseId: string;
  refundId: string;
}) {
  const [purchase, refund] = await Promise.all([
    rowById(purchaseId),
    rowById(refundId),
  ]);
  if (!isPurchase(purchase)) {
    throw new Error('Pick a purchase (money going out)');
  }
  if (!isInflow(refund)) {
    throw new Error('Pick money coming back');
  }
  checkCurrency(purchase, refund);
  const records = await loadRecords();
  if (linkedIds(records).has(refund.id)) {
    throw new Error('This is already linked to a purchase');
  }
  const existing = records.get(purchase.id);
  const refunded = existing ? await refundedSoFar(existing) : 0;
  const record: RefundRecord = {
    version: 1,
    // Not marked as due: nothing more is expected than what came back.
    amount: existing?.isExpected ? existing.amount : refunded + refund.amount,
    refundIds: [...(existing?.refundIds ?? []), refund.id],
    isExpected: existing?.isExpected ?? false,
  };
  await saveRecord(purchase.id, record);

  const getsCategory =
    !refund.offbudget && !purchase.is_parent && purchase.category != null;
  await applyUpdates([
    {
      ...markUpdate(refund, 'refund'),
      ...(getsCategory ? { category: purchase.category ?? undefined } : {}),
    },
    markUpdate(purchase, purchaseMark(record.amount, refunded + refund.amount)),
  ]);
}

/** Undoes a link; the inflow keeps its category. */
export async function unlinkRefund({
  purchaseId,
  refundId,
}: {
  purchaseId: string;
  refundId: string;
}) {
  const record = (await loadRecords()).get(purchaseId);
  if (!record || !record.refundIds.includes(refundId)) {
    throw new Error('These are not linked');
  }
  const refund = await rowById(refundId);
  const updates = refund ? [markUpdate(refund, null)] : [];
  updates.push(
    ...(await saveRefundsLeft(
      purchaseId,
      record,
      record.refundIds.filter(id => id !== refundId),
    )),
  );
  await applyUpdates(updates);
}

/**
 * Saves a purchase's record with only these refunds left, and returns its
 * new mark. A purchase that was only tracked because of them (not marked as
 * due) expects no more than what is left, and nothing without any.
 */
async function saveRefundsLeft(
  purchaseId: string,
  record: RefundRecord,
  refundIds: string[],
) {
  const refunded = await refundedSoFar({ ...record, refundIds });
  const isStillTracked = record.isExpected || refundIds.length > 0;
  const amount = record.isExpected ? record.amount : refunded;
  await saveRecord(
    purchaseId,
    isStillTracked ? { ...record, amount, refundIds } : null,
  );
  const purchase = await rowById(purchaseId);
  return purchase
    ? [
        markUpdate(
          purchase,
          isStillTracked ? purchaseMark(amount, refunded) : null,
        ),
      ]
    : [];
}

/**
 * Keeps refunds right after payments were deleted or changed by hand: a
 * deleted refund no longer counts, a deleted purchase lets go of its refund
 * (so it can be linked to another one), and the marks follow. Returns
 * whether anything changed.
 */
export async function settleRefunds(changedIds: string[]): Promise<boolean> {
  const records = await loadRecords();
  if (records.size === 0) {
    return false;
  }
  const rows = await rowsById([...records.keys(), ...linkedIds(records)]);
  const changed = new Set(changedIds);
  const updates: Array<Partial<TransactionEntity> & { id: string }> = [];
  for (const [purchaseId, record] of records) {
    const refunds = record.refundIds.filter(id => rows.has(id));
    if (!rows.has(purchaseId)) {
      await saveRecord(purchaseId, null);
      updates.push(...refunds.map(id => markUpdate(rows.get(id) as Row, null)));
    } else if (
      refunds.length < record.refundIds.length ||
      [purchaseId, ...refunds].some(id => changed.has(id))
    ) {
      updates.push(...(await saveRefundsLeft(purchaseId, record, refunds)));
    }
  }
  const real = updates.filter(
    update => (rows.get(update.id)?.notes ?? '') !== update.notes,
  );
  await applyUpdates(real);
  return updates.length > 0;
}

/** When two payments are merged, the one that stays takes over the refund. */
export async function moveRefund(fromId: string, toId: string) {
  const records = await loadRecords();
  for (const [purchaseId, record] of records) {
    if (record.refundIds.includes(fromId)) {
      const refundIds = [
        ...new Set(record.refundIds.map(id => (id === fromId ? toId : id))),
      ];
      await saveRecord(purchaseId, { ...record, refundIds });
      const refund = await rowById(toId);
      await applyUpdates(refund ? [markUpdate(refund, 'refund')] : []);
    }
  }
  const moved = records.get(fromId);
  if (moved) {
    const kept = records.get(toId);
    await saveRecord(fromId, null);
    await saveRecord(toId, {
      ...moved,
      refundIds: [...new Set([...(kept?.refundIds ?? []), ...moved.refundIds])],
      isExpected: moved.isExpected || kept?.isExpected === true,
    });
  }
  await settleRefunds([toId]);
}

/**
 * Nothing more is coming back: a purchase with part of its refund keeps
 * that part (and shows as refunded); one with none stops being tracked.
 */
export async function stopRefund({ purchaseId }: { purchaseId: string }) {
  const records = await loadRecords();
  const record = records.get(purchaseId);
  if (!record) {
    return;
  }
  const refunded = await refundedSoFar(record);
  const purchase = await rowById(purchaseId);
  if (refunded > 0) {
    await saveRecord(purchaseId, { ...record, amount: refunded });
  } else {
    await saveRecord(purchaseId, null);
  }
  if (purchase) {
    await applyUpdates([markUpdate(purchase, refunded > 0 ? 'done' : null)]);
  }
}

/** Tags used in notes, with how often on money out and money in. */
export async function listRefundTags(): Promise<RefundTag[]> {
  const rows = await db.all<{ amount: number; notes: string }>(
    `SELECT t.amount, t.notes FROM v_transactions_internal_alive t
     WHERE t.tombstone = 0 AND t.is_parent = 0 AND t.transfer_id IS NULL
       AND instr(t.notes, '#') > 0`,
  );
  const counts = new Map<string, RefundTag>();
  for (const row of rows) {
    for (const tag of new Set(tagsIn(row.notes))) {
      const entry = counts.get(tag) ?? { tag, outflows: 0, inflows: 0 };
      if (row.amount < 0) entry.outflows++;
      if (row.amount > 0) entry.inflows++;
      counts.set(tag, entry);
    }
  }
  return [...counts.values()]
    .sort(
      (a, b) =>
        b.outflows + b.inflows - (a.outflows + a.inflows) ||
        a.tag.localeCompare(b.tag),
    )
    .slice(0, 20);
}

/**
 * Guesses which tags meant "refund due" and "refunded": the pair where the
 * most tagged inflows pay back a tagged purchase of the same amount.
 */
async function suggestRefundTags(): Promise<RefundTagPair | null> {
  const rows = await db.all<{ amount: number; date: number; notes: string }>(
    `SELECT t.amount, t.date, t.notes FROM v_transactions_internal_alive t
     WHERE t.tombstone = 0 AND t.is_parent = 0 AND t.transfer_id IS NULL
       AND instr(t.notes, '#') > 0`,
  );
  const outflows = new Map<string, Array<{ amount: number; date: number }>>();
  const inflows = new Map<string, Array<{ amount: number; date: number }>>();
  for (const row of rows) {
    const side = row.amount < 0 ? outflows : inflows;
    for (const tag of new Set(tagsIn(row.notes))) {
      side.set(tag, [...(side.get(tag) ?? []), row]);
    }
  }
  let best: { pair: RefundTagPair; matches: number } | null = null;
  for (const [dueTag, bought] of outflows) {
    for (const [doneTag, back] of inflows) {
      if (doneTag === dueTag) {
        continue;
      }
      const matches = back.filter(inflow =>
        bought.some(
          out => -out.amount === inflow.amount && out.date <= inflow.date,
        ),
      ).length;
      if (matches > 0 && (!best || matches > best.matches)) {
        best = { pair: { dueTag, doneTag }, matches };
      }
    }
  }
  return best?.pair ?? null;
}

/**
 * Brings refunds over from tags (such as flags from another budgeting app,
 * which arrive as tags like "#green"): purchases tagged `dueTag` become
 * refunds due, and inflows tagged `doneTag` are linked to the purchase they
 * most likely pay back. The tags are taken off what was brought over.
 */
export async function refundsFromTags({
  dueTag,
  doneTag,
}: {
  dueTag: string;
  doneTag?: string | null;
}): Promise<{ purchases: number; linked: number }> {
  const tagged = async (tag: string) =>
    (
      await db.all<Row>(
        `${SELECT_ROWS} AND t.is_parent = 0 AND t.transfer_id IS NULL
           AND t.notes LIKE ?`,
        [`%#${tag}%`],
      )
    ).filter(row => tagsIn(row.notes).includes(tag));

  const records = await loadRecords();
  const purchases = (await tagged(dueTag)).filter(
    row => row.amount < 0 && !records.has(row.id),
  );
  const inflows = doneTag
    ? (await tagged(doneTag))
        .filter(row => row.amount > 0 && !linkedIds(records).has(row.id))
        .sort((a, b) => a.date - b.date)
    : [];

  const state = new Map(
    purchases.map(row => [
      row.id,
      { row, refunded: 0, refundIds: [] as string[] },
    ]),
  );
  const updates = new Map<
    string,
    Partial<TransactionEntity> & { id: string }
  >();
  let linked = 0;
  for (const inflow of inflows) {
    let best: { id: string; score: number; days: number } | null = null;
    for (const [id, entry] of state) {
      const left = -entry.row.amount - entry.refunded;
      const score = scoreFor(entry.row, inflow, left);
      const days = inflow.date - entry.row.date;
      if (
        score > 0 &&
        (!best ||
          score > best.score ||
          (score === best.score && days < best.days))
      ) {
        best = { id, score, days };
      }
    }
    const entry = best ? state.get(best.id) : undefined;
    if (!entry) {
      continue;
    }
    entry.refunded += inflow.amount;
    entry.refundIds.push(inflow.id);
    linked++;
    const gets =
      !inflow.offbudget && !entry.row.is_parent && entry.row.category != null;
    updates.set(inflow.id, {
      id: inflow.id,
      notes:
        withRefundMark(withoutTag(inflow.notes, doneTag ?? ''), 'refund') ?? '',
      ...(gets ? { category: entry.row.category ?? undefined } : {}),
    });
  }

  for (const [id, entry] of state) {
    await saveRecord(id, {
      version: 1,
      amount: -entry.row.amount,
      refundIds: entry.refundIds,
      isExpected: true,
    });
    updates.set(id, {
      id,
      notes:
        withRefundMark(
          withoutTag(entry.row.notes, dueTag),
          purchaseMark(-entry.row.amount, entry.refunded),
        ) ?? '',
    });
  }
  await applyUpdates([...updates.values()]);
  return { purchases: state.size, linked };
}
