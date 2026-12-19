// GuapWise: repaying a loan with the savings kept for it, in one step.
//
// The money moves from the savings account to the loan as a transfer. When
// the savings account is in the budget, the transfer is spent from the
// savings category (Emergency moat), so the promise in the budget and the
// cash leave together. The loan remembers the choice, and undo reverses
// both.
import { v4 as uuidv4 } from 'uuid';

import * as connection from '#platform/server/connection';
import * as db from '#server/db';
import { batchUpdateTransactions } from '#server/transactions';

export async function repayLoanWithSavings({
  loanId,
  fromAccountId,
  categoryId,
  amount,
  date,
  settings,
  notes,
}: {
  loanId: string;
  fromAccountId: string;
  categoryId: string | null;
  /** Positive, integer cents. */
  amount: number;
  date: string;
  /** The loan's settings with the choice recorded (JSON). */
  settings: string;
  notes: string;
}): Promise<{ ok: true } | { error: string }> {
  if (!(amount > 0)) return { error: 'nothing-to-repay' };
  const payee = await db.first<{ id: string }>(
    'SELECT id FROM payees WHERE transfer_acct = ? AND tombstone = 0',
    [loanId],
  );
  const from = await db.first<{ offbudget: number }>(
    'SELECT offbudget FROM accounts WHERE id = ? AND tombstone = 0',
    [fromAccountId],
  );
  if (!payee || !from) return { error: 'missing-account' };

  await batchUpdateTransactions({
    added: [
      {
        id: uuidv4(),
        account: fromAccountId,
        payee: payee.id,
        amount: -amount,
        date,
        notes,
        category: from.offbudget ? undefined : (categoryId ?? undefined),
        cleared: false,
      },
    ],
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
