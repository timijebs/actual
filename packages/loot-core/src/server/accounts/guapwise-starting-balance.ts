import * as db from '#server/db';
import type { AccountEntity, TransactionEntity } from '#types/models';

/**
 * The balance typed when an account was made already holds everything up to
 * that day. Bringing in older payments afterwards would count them twice, so
 * the starting balance takes them out again and moves to before the first of
 * them. The account keeps the balance the bank shows.
 */
export async function keepStartingBalance(
  accountId: AccountEntity['id'],
  addedIds: Array<TransactionEntity['id']>,
) {
  const start = await db.first<
    Pick<db.DbTransaction, 'id' | 'amount' | 'date'>
  >(
    `SELECT id, amount, date FROM transactions
      WHERE acct = ? AND starting_balance_flag = 1 AND tombstone = 0
      ORDER BY date LIMIT 1`,
    [accountId],
  );
  if (!start || addedIds.length === 0) {
    return;
  }

  const added = new Set(addedIds);
  const older = (
    await db.all<Pick<db.DbTransaction, 'id' | 'amount' | 'date'>>(
      `SELECT id, amount, date FROM transactions
        WHERE acct = ? AND isChild = 0 AND tombstone = 0 AND date <= ?`,
      [accountId, start.date],
    )
  ).filter(transaction => added.has(transaction.id));
  if (older.length === 0) {
    return;
  }

  const total = older.reduce((sum, { amount }) => sum + (amount ?? 0), 0);
  const first = Math.min(...older.map(({ date }) => date));
  await db.updateTransaction({
    id: start.id,
    amount: start.amount - total,
    date: db.fromDateRepr(first),
  });
}
