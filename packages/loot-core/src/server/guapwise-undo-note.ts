/** GuapWise: says in a few words what an undo or redo just changed. */
import { logger } from '#platform/server/log';

import * as db from './db';

export type UndoNote =
  /** One category's assigned amount in one month, as it is now. */
  | { kind: 'assigned'; category: string; month: string; amount: number }
  /** Assigned amounts of several categories. */
  | { kind: 'assigned-many'; number: number }
  | { kind: 'transaction'; payee: string | null; amount: number }
  | { kind: 'transactions'; number: number }
  | {
      kind:
        | 'schedule'
        | 'category'
        | 'group'
        | 'account'
        | 'note'
        | 'payee'
        | 'rule'
        | 'setting';
    };

const OTHER_KINDS = [
  ['schedules', 'schedule'],
  ['schedules_next_date', 'schedule'],
  ['categories', 'category'],
  ['category_groups', 'group'],
  ['accounts', 'account'],
  ['notes', 'note'],
  ['payees', 'payee'],
  ['rules', 'rule'],
  ['preferences', 'setting'],
] as const;

/** Reads the change from the database, after it was put back. */
export async function describeUndo(
  messages: Array<{ dataset: string; row: string }>,
): Promise<UndoNote | null> {
  try {
    const rowsOf = (dataset: string) => [
      ...new Set(
        messages
          .filter(message => message.dataset === dataset)
          .map(message => message.row),
      ),
    ];

    const transactions = rowsOf('transactions');
    if (transactions.length > 0) {
      const first = await db.first<{
        amount: number | null;
        payee: string | null;
        transferred_id: string | null;
      }>(
        `SELECT t.amount, COALESCE(a.name, p.name) AS payee, t.transferred_id
         FROM transactions t
         LEFT JOIN payee_mapping pm ON pm.id = t.description
         LEFT JOIN payees p ON p.id = pm.targetId
         LEFT JOIN accounts a ON a.id = p.transfer_acct
         WHERE t.id = ?`,
        [transactions[0]],
      );
      // The two halves of a transfer are one entry to the user
      const isOne =
        transactions.length === 1 ||
        (transactions.length === 2 &&
          first?.transferred_id === transactions[1]);
      return first && isOne
        ? { kind: 'transaction', payee: first.payee, amount: first.amount ?? 0 }
        : { kind: 'transactions', number: transactions.length };
    }

    const budgets = rowsOf('zero_budgets');
    if (budgets.length === 1) {
      const row = await db.first<{
        month: number;
        amount: number | null;
        name: string;
      }>(
        `SELECT b.month, b.amount, c.name FROM zero_budgets b
         JOIN categories c ON c.id = b.category WHERE b.id = ?`,
        [budgets[0]],
      );
      if (row) {
        const month = String(row.month);
        return {
          kind: 'assigned',
          category: row.name,
          month: `${month.slice(0, 4)}-${month.slice(4, 6)}`,
          amount: row.amount ?? 0,
        };
      }
    }
    if (budgets.length > 0) {
      return { kind: 'assigned-many', number: budgets.length };
    }

    const other = OTHER_KINDS.find(([dataset]) => rowsOf(dataset).length > 0);
    return other ? { kind: other[1] } : null;
  } catch (error) {
    // The undo itself worked, so a missing note must not get in its way
    logger.error('Could not describe the undo', error);
    return null;
  }
}
