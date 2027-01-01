// GuapWise: what a connected AI changed, and how to put it back.
//
// The app's own Undo only knows what this device did, so a change made by an
// AI on the server is kept as the list of values it touched. Undoing writes
// the old values back like any other edit, from any device.
import { Timestamp } from '@actual-app/crdt';

import * as db from '#server/db';
import { runMutator } from '#server/mutators';
import { sendMessages } from '#server/sync';
import type { Message } from '#server/sync';
import { clearUndo, getUndoHistory, undoMessage, withUndo } from '#server/undo';
import type { AiChangeCell } from '#shared/guapwise-ai';

const BUDGET_TABLES = ['zero_budgets', 'reflect_budgets'];

/** Tables whose rows a change can touch; anything else is left alone. */
const UNDOABLE_TABLES = [
  ...BUDGET_TABLES,
  'accounts',
  'transactions',
  'payees',
  'payee_mapping',
  'categories',
  'category_groups',
  'rules',
  'notes',
  'preferences',
  'schedules',
  'schedules_next_date',
];

function plain(value: Message['value'] | undefined): string | number | null {
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

/**
 * Runs a change and returns every value it touched. Only for the AI worker,
 * where nobody uses Undo: it starts the undo history afresh each time.
 */
export async function recordChange<T>(
  change: () => Promise<T>,
): Promise<{ result: T; cells: AiChangeCell[] }> {
  return runMutator(async () => {
    clearUndo();
    try {
      const result = await withUndo(change);
      const cells = new Map<string, AiChangeCell>();
      for (const entry of getUndoHistory().history) {
        if (entry.type !== 'messages') continue;
        for (const message of entry.messages) {
          if (!UNDOABLE_TABLES.includes(message.dataset)) continue;
          const back: Message | null = undoMessage(message, entry.oldData);
          if (!back) continue;
          const key = [back.dataset, back.row, back.column].join('\n');
          const known = cells.get(key);
          // A row that did not exist is taken away by its tombstone
          const isNewRow = back.column !== message.column;
          const after = isNewRow ? 0 : plain(message.value);
          if (known) {
            known.after = after;
          } else {
            cells.set(key, {
              dataset: back.dataset,
              row: back.row,
              column: back.column,
              before: plain(back.value),
              after,
              how:
                BUDGET_TABLES.includes(back.dataset) && back.column === 'amount'
                  ? 'add'
                  : 'restore',
            });
          }
        }
      }
      return {
        result,
        cells: [...cells.values()].filter(cell => cell.before !== cell.after),
      };
    } finally {
      clearUndo();
    }
  });
}

/** The value as it is now; undefined when the row does not exist. */
async function currentValue({
  dataset,
  row,
  column,
}: AiChangeCell): Promise<string | number | null | undefined> {
  if (!UNDOABLE_TABLES.includes(dataset) || !/^\w+$/.test(column)) {
    throw new Error('This change cannot be undone');
  }
  const found = await db.first<{ value: string | number | null }>(
    `SELECT ${column} AS value FROM ${dataset} WHERE id = ?`,
    [row],
  );
  return found ? (found.value ?? null) : undefined;
}

/**
 * Whether something else uses a row that was made for a change. In this
 * order, so that what a new row leaned on is free by the time it is asked.
 */
const USES: Record<string, (id: string) => Promise<unknown>> = {
  accounts: id =>
    db.first(
      'SELECT id FROM v_transactions_internal_alive WHERE account = ? LIMIT 1',
      [id],
    ),
  categories: id =>
    db.first(
      `SELECT id FROM v_transactions_internal_alive WHERE category = ?
       UNION SELECT id FROM zero_budgets WHERE category = ? AND amount != 0
       LIMIT 1`,
      [id, id],
    ),
  category_groups: id =>
    db.first(
      'SELECT id FROM categories WHERE cat_group = ? AND tombstone = 0 LIMIT 1',
      [id],
    ),
  payees: id =>
    db.first(
      `SELECT t.id FROM v_transactions_internal_alive t WHERE t.payee = ?
       UNION SELECT a.id FROM payees p JOIN accounts a ON a.id = p.transfer_acct
         WHERE p.id = ? AND a.tombstone = 0
       UNION SELECT r.id FROM rules r
         WHERE r.tombstone = 0
           AND (instr(r.conditions, ?) > 0 OR instr(r.actions, ?) > 0)
       LIMIT 1`,
      [id, id, id, id],
    ),
};

async function apply(cells: Array<AiChangeCell & { value: Message['value'] }>) {
  if (cells.length === 0) return;
  await sendMessages(
    cells.map(({ dataset, row, column, value }) => {
      const timestamp = Timestamp.send();
      if (!timestamp) throw new Error('The clock is not ready');
      return { dataset, row, column, value, timestamp };
    }),
  );
}

/** A new account with later payments stays whole, its first balance too. */
async function isNewAccountInUse(cells: AiChangeCell[]) {
  const own = new Set(
    cells
      .filter(({ dataset }) => dataset === 'transactions')
      .map(({ row }) => row),
  );
  for (const { dataset, row, column, before } of cells) {
    if (dataset !== 'accounts' || column !== 'tombstone' || before !== 1) {
      continue;
    }
    const rows = await db.all<{ id: string }>(
      'SELECT id FROM v_transactions_internal_alive WHERE account = ?',
      [row],
    );
    if (rows.some(({ id }) => !own.has(id))) return true;
  }
  return false;
}

/**
 * Puts a change back. A value that was edited again since stays as it is;
 * `kept` counts those. Assigned amounts give back exactly what the change
 * added, so they always add up. Runs inside a mutator.
 */
export async function undoCells(
  cells: AiChangeCell[],
): Promise<{ kept: number }> {
  if (await isNewAccountInUse(cells)) return { kept: 1 };
  let kept = 0;
  const back: Array<AiChangeCell & { value: Message['value'] }> = [];
  const made: AiChangeCell[] = [];
  for (const cell of cells) {
    if (
      Object.hasOwn(USES, cell.dataset) &&
      cell.column === 'tombstone' &&
      cell.before === 1
    ) {
      made.push(cell);
      continue;
    }
    const now = await currentValue(cell);
    if (now === undefined) continue;
    if (cell.how === 'add') {
      const added = Number(cell.after ?? 0) - Number(cell.before ?? 0);
      back.push({ ...cell, value: Number(now ?? 0) - added });
    } else if (
      cell.column === 'tombstone'
        ? Boolean(now) === Boolean(cell.after)
        : now === cell.after
    ) {
      back.push({ ...cell, value: cell.before });
    } else if (cell.dataset !== 'notes' && cell.column !== 'sort_order') {
      kept++;
    }
  }
  await apply(back);

  // What was made for the change goes too, unless something uses it now
  for (const [dataset, isUsed] of Object.entries(USES)) {
    const unused: typeof back = [];
    for (const cell of made.filter(each => each.dataset === dataset)) {
      if (!(await isUsed(cell.row))) {
        unused.push({ ...cell, value: 1 });
      } else if (dataset !== 'payees') {
        kept++;
      }
    }
    await apply(unused);
  }
  return { kept };
}
