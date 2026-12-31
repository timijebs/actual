// GuapWise: whole transfers when two devices disagree.
//
// One device makes a payment a transfer, which adds the other half, while
// the other device deletes that payment, or changes its amount or payee,
// without knowing about the half. Each change is fine by itself, but once
// both devices have both, the half is left alone in its account or has the
// old amount: money from nowhere. So after every sync the halves that just
// changed are put right, the way one device would have done it. Both devices
// come to the same answer by themselves.
import * as db from '#server/db';
import { addReceivedListener } from '#server/sync';
import type { Message } from '#server/sync';

import { accountCurrency } from './guapwise-transfer-currency';
import { getTransferredAccount, onUpdate, releaseBankHalf } from './transfer';

type Half = {
  id: string;
  acct: string;
  date: number;
  amount: number;
  tombstone: number;
  financial_id: string | null;
  isChild: number | null;
};

const HALF_COLUMNS = [
  'id',
  'acct',
  'date',
  'amount',
  'tombstone',
  'financial_id',
  'isChild',
];

/**
 * Which transactions point to which other one. Read once for a whole sync:
 * finding them goes through every transaction, and doing that for each one
 * that came in kept a budget with years of data busy for many seconds.
 */
async function readLinks() {
  const rows = await db.all<{ id: string; other: string }>(
    `SELECT id, transferred_id AS other FROM transactions
     WHERE transferred_id IS NOT NULL`,
  );
  const links = new Map<string, Set<string>>();
  for (const { id, other } of rows) {
    links.set(id, (links.get(id) ?? new Set()).add(id));
    links.set(other, (links.get(other) ?? new Set()).add(id));
  }
  return links;
}

/** The two halves of the transfer that one of these ids points along. */
async function getHalves(ids: string[]): Promise<[Half, Half] | null> {
  const columns = (table: string) =>
    HALF_COLUMNS.map(name => `${table}.${name}`).join(', ');
  const [half] = await db.all<Half & { other: string }>(
    `SELECT ${columns('t')}, t.transferred_id AS other FROM transactions t
     JOIN transactions other ON other.id = t.transferred_id
     WHERE t.id IN (${ids.map(() => '?').join(', ')})
     ORDER BY t.tombstone LIMIT 1`,
    ids,
  );
  if (!half) return null;
  const other = await db.first<Half>(
    `SELECT ${columns('t')} FROM transactions t WHERE t.id = ?`,
    [half.other],
  );
  return other ? [half, other] : null;
}

async function settleHalfTransfers(messages: Message[]) {
  const changed = messages.filter(
    ({ dataset, column }) =>
      dataset === 'transactions' &&
      ['tombstone', 'transferred_id', 'amount', 'description', 'acct'].includes(
        column,
      ),
  );
  if (changed.length === 0) return;
  // Brought back on the other device (Undo): its half comes back with it
  const broughtBack = new Set(
    changed
      .filter(({ column, value }) => column === 'tombstone' && value === 0)
      .map(({ row }) => row),
  );

  // A half that was alone already (older versions left some behind when a
  // bank was unlinked) is a payment the user lives with: a new amount or
  // payee for it is no reason to take it away. Only what this sync parted is.
  const parted = new Set(
    changed
      .filter(
        ({ column, value }) =>
          (column === 'tombstone' && value === 1) ||
          (column === 'transferred_id' && value != null),
      )
      .map(({ row }) => row),
  );

  const links = await readLinks();
  for (const row of new Set(changed.map(message => message.row))) {
    const ids = links.get(row);
    const halves = ids ? await getHalves([...ids]) : null;
    if (!halves || halves[0].tombstone) continue;
    const [half, other] = halves;
    if (!other.tombstone) {
      if (!(await settlePayees(half, other))) await settleAmounts(half, other);
    } else if (broughtBack.has(half.id)) {
      await db.updateTransaction({ id: other.id, tombstone: 0 });
    } else if (!parted.has(half.id) && !parted.has(other.id)) {
      continue;
    } else if (half.isChild) {
      // Part of a split: the split still has to add up
      await db.updateTransaction({
        id: half.id,
        transfer_id: null,
        payee: null,
      });
    } else if (half.financial_id != null) {
      // The bank reported it, so it did happen
      await releaseBankHalf({ id: other.id, transfer_id: half.id });
    } else {
      await db.deleteTransaction({ id: half.id });
    }
  }
}

/** The half in which one of these was changed last, on whichever device. */
async function lastTyped(columns: string[], half: Half, other: Half) {
  const [last] = await db.all<{ row: string }>(
    `SELECT row FROM messages_crdt
     WHERE dataset = 'transactions' AND row IN (?, ?)
       AND column IN (${columns.map(() => '?').join(', ')})
     ORDER BY timestamp DESC LIMIT 1`,
    [half.id, other.id, ...columns],
  );
  if (!last) return null;
  return last.row === half.id ? half : other;
}

/**
 * Two halves that do not name each other's account (one device moved the
 * transfer elsewhere, or made it an ordinary payment again): the one changed
 * last is right, and the other half follows as usual. False when they agree.
 */
async function settlePayees(half: Half, other: Half) {
  const [one, two] = await Promise.all([
    db.getTransaction(half.id),
    db.getTransaction(other.id),
  ]);
  if (
    (await getTransferredAccount(one)) === two.account &&
    (await getTransferredAccount(two)) === one.account
  ) {
    return false;
  }
  const last = await lastTyped(['description', 'acct'], half, other);
  if (!last) return false;
  const right = last === half ? one : two;
  if ((await getTransferredAccount(right)) === right.account) return false;
  await onUpdate(right, { payee: right.payee });
  return true;
}

/** Two halves with different amounts: the one typed last is right. */
async function settleAmounts(half: Half, other: Half) {
  if (half.amount === -other.amount) return;
  // Two currencies never have the same amount, also when no rate is known
  const [one, two] = await Promise.all([
    accountCurrency(half.acct),
    accountCurrency(other.acct),
  ]);
  if (one?.code !== two?.code) return;

  const last = await lastTyped(['amount'], half, other);
  if (!last) return;
  // A part of a split keeps its amount, or the split would not add up
  const right =
    half.isChild || (last === half && !other.isChild) ? half : other;
  const wrong = right === half ? other : half;
  await db.updateTransaction({ id: wrong.id, amount: -right.amount });
}

let unlisten: (() => void) | null = null;

export function listen() {
  leaveHalfTransfersToTheApp();
  unlisten = addReceivedListener(settleHalfTransfers);
}

/** For a process that only reads along: it may not change the budget. */
export function leaveHalfTransfersToTheApp() {
  unlisten?.();
  unlisten = null;
}
