// GuapWise: repaying a loan with the savings kept for it, in one step.
//
// The money moves from each savings account to the loan as a transfer. When
// a savings account is in the budget, the transfer is spent from the
// savings category (Emergency moat), so the promise in the budget and the
// cash leave together. The loan remembers the choice, and undo reverses
// both.
import { v4 as uuidv4 } from 'uuid';

import * as connection from '#platform/server/connection';
import * as db from '#server/db';
import { batchUpdateTransactions } from '#server/transactions';

export async function repayLoanWithSavings({
  loanId,
  sources,
  categoryId,
  date,
  settings,
  notes,
}: {
  loanId: string;
  /** The savings accounts it comes from; amounts positive, integer cents. */
  sources: Array<{ accountId: string; amount: number }>;
  categoryId: string | null;
  date: string;
  /** The loan's settings with the choice recorded (JSON). */
  settings: string;
  notes: string;
}): Promise<{ ok: true } | { error: string }> {
  if (sources.length === 0 || sources.some(({ amount }) => !(amount > 0))) {
    return { error: 'nothing-to-repay' };
  }
  const payee = await db.first<{ id: string }>(
    'SELECT id FROM payees WHERE transfer_acct = ? AND tombstone = 0',
    [loanId],
  );
  const accounts = new Map(
    (
      await db.all<{ id: string; offbudget: number }>(
        'SELECT id, offbudget FROM accounts WHERE tombstone = 0',
      )
    ).map(account => [account.id, account]),
  );
  if (!payee || sources.some(({ accountId }) => !accounts.has(accountId))) {
    return { error: 'missing-account' };
  }

  await batchUpdateTransactions({
    added: sources.map(({ accountId, amount }) => ({
      id: uuidv4(),
      account: accountId,
      payee: payee.id,
      amount: -amount,
      date,
      notes,
      category: accounts.get(accountId)?.offbudget
        ? undefined
        : (categoryId ?? undefined),
      cleared: false,
    })),
  });
  await db.update('preferences', {
    id: `guapwise-loan-${loanId}`,
    value: settings,
  });
  connection.send('sync-event', {
    type: 'success',
    tables: ['transactions', 'preferences', 'prefs'],
    syncDisabled: false,
  });
  return { ok: true };
}
