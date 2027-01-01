// GuapWise: the tools a connected AI changes the budget with. Each checks
// everything first, so a call either does all it was asked or nothing, and
// says what it did in one line for the list of changes.
import { v4 as uuidv4 } from 'uuid';

import { setBudget, transferCategory } from '#server/budget/actions';
import { getCategoryTargets } from '#server/budget/guapwise-auto-assign';
import { saveTarget } from '#server/budget/guapwise-target-save';
import * as db from '#server/db';
import { listPayInNPlans } from '#server/schedules/guapwise-pay-in-n';
import { settleRefunds } from '#server/schedules/guapwise-refunds';
import * as sheet from '#server/sheet';
import { batchMessages } from '#server/sync';
import { batchUpdateTransactions } from '#server/transactions';
import { runRules } from '#server/transactions/transaction-rules';
import {
  replaceTarget,
  serializeTargets,
  targetForMonth,
} from '#shared/guapwise-targets';
import type { GwTarget } from '#shared/guapwise-targets';
import * as monthUtils from '#shared/months';
import {
  makeChild,
  recalculateSplit,
  ungroupTransaction,
  updateTransaction,
} from '#shared/transactions';
import type { PayeeEntity, TransactionEntity } from '#types/models';

import { recordChange } from './guapwise-ai-changes';
import {
  AiToolError,
  askFirst,
  findAccount,
  findCategory,
  findExpenseCategory,
  HIDDEN_NAME,
  money,
  toAmount,
  toCents,
} from './guapwise-ai-data';
import type { AiAccount, AiContext } from './guapwise-ai-data';
import {
  cell,
  describeTarget,
  describeTransactions,
  readyMonth,
  unassignedNow,
} from './guapwise-ai-look';

type SplitLine = { amount: number; category?: string; notes?: string };

type Summary = { summary: string; accounts?: string[] };

/** Runs a change, waits for the budget to add up again, and keeps a record. */
export async function change<T>(
  { summary, accounts = [] }: Summary,
  run: () => Promise<T>,
) {
  const { cells } = await recordChange(run);
  await sheet.waitOnSpreadsheet();
  return { summary, accounts: [...new Set(accounts)], cells };
}

export function accountMoney(
  context: AiContext,
  account: AiAccount,
  cents: number,
) {
  return money(cents, account.currency || context.currency);
}

export function monthName(month: string) {
  return monthUtils.format(month, 'MMMM yyyy');
}

function lineCategory(context: AiContext, line: SplitLine) {
  return line.category ? findCategory(context, line.category) : null;
}

/** The lines of a split, checked: they add up, and none is empty. */
function makeLines(
  context: AiContext,
  parent: TransactionEntity,
  lines: SplitLine[],
  account: AiAccount,
  where: string,
): TransactionEntity[] {
  if (account.offbudget) {
    throw new AiToolError(
      `${where}: "${account.name}" is only followed, not part of the budget, so its transactions have no categories and can't be split.`,
    );
  }
  const amounts = lines.map(line => toCents(line.amount, `${where} splits`));
  if (amounts.includes(0)) {
    throw new AiToolError(`${where}: a split line can't be 0.`);
  }
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  const missing = parent.amount - total;
  if (missing !== 0) {
    throw new AiToolError(
      `${where}: the splits add up to ${toAmount(total)}, not ${toAmount(parent.amount)}. ${toAmount(missing)} is missing. Tax, discounts and tips need a line too.`,
    );
  }
  return lines.map((line, index) =>
    makeChild(parent, {
      amount: amounts[index],
      category: lineCategory(context, line)?.id ?? null,
      notes: line.notes || null,
      sort_order: -(index + 1),
    }),
  );
}

function categoryList(context: AiContext, lines: SplitLine[]) {
  const names = [
    ...new Set(
      lines.map(line => lineCategory(context, line)?.name ?? 'no category'),
    ),
  ];
  return names.length > 4
    ? `${names.slice(0, 4).join(', ')} and ${names.length - 4} more`
    : names.join(', ');
}

/** Money that has not moved yet belongs in a scheduled transaction. */
function checkDate(date: string, where: string) {
  // The user can be a day ahead of the server
  if (date > monthUtils.addDays(monthUtils.currentDay(), 1)) {
    throw new AiToolError(
      `${where}: ${date} is in the future. GuapWise only counts money that moved; the user can schedule it in GuapWise.`,
    );
  }
}

/** Finds payees by name, and makes the missing ones inside the change. */
export function payeeMaker() {
  const made = new Map<string, Promise<PayeeEntity['id']>>();
  return (name: string): Promise<PayeeEntity['id']> => {
    const key = name.trim().toLowerCase();
    let id = made.get(key);
    if (!id) {
      id = (async () => {
        const known = await db.getPayeeByName(name.trim());
        return known ? known.id : db.insertPayee({ name: name.trim() });
      })();
      made.set(key, id);
    }
    return id;
  };
}

export async function transferPayee(account: AiAccount): Promise<string> {
  const payee = await db.first<{ id: string }>(
    'SELECT id FROM payees WHERE transfer_acct = ? AND tombstone = 0',
    [account.id],
  );
  if (!payee) throw new AiToolError(`"${account.name}" takes no transfers.`);
  return payee.id;
}

export type AddArgs = {
  transactions: Array<{
    account: string;
    date: string;
    amount: number;
    payee?: string;
    transfer_to?: string;
    category?: string;
    notes?: string;
    cleared?: boolean;
    splits?: SplitLine[];
  }>;
  allow_duplicates?: boolean;
};

export async function addTransactions(context: AiContext, args: AddArgs) {
  const now = Date.now();
  const plans: Array<{
    item: AddArgs['transactions'][number];
    account: AiAccount;
    target: AiAccount | null;
    transaction: TransactionEntity;
  }> = [];
  const duplicates: string[] = [];
  const touched: string[] = [];

  for (const [index, item] of args.transactions.entries()) {
    const where = `transactions[${index}]`;
    const account = findAccount(context, item.account);
    if (account.closed) {
      throw new AiToolError(`${where}: "${account.name}" is closed.`);
    }
    checkDate(item.date, where);
    const amount = toCents(item.amount, `${where} amount`);
    if (amount === 0) throw new AiToolError(`${where}: the amount is 0.`);
    const target = item.transfer_to
      ? findAccount(context, item.transfer_to)
      : null;
    if (target) {
      if (target.id === account.id || target.closed) {
        throw new AiToolError(
          `${where}: a transfer goes to another open account.`,
        );
      }
      if (item.payee || item.splits) {
        throw new AiToolError(
          `${where}: a transfer has no payee and no splits.`,
        );
      }
    }
    const category = item.category
      ? findCategory(context, item.category)
      : null;
    if (category && account.offbudget) {
      throw new AiToolError(
        `${where}: "${account.name}" is only followed, not part of the budget, so its transactions have no category.`,
      );
    }
    if (category && target && !target.offbudget) {
      throw new AiToolError(
        `${where}: a transfer between two budget accounts has no category; the money stays in the budget.`,
      );
    }
    if (category && item.splits) {
      throw new AiToolError(
        `${where}: give each split line its category, not the whole transaction.`,
      );
    }
    const transaction: TransactionEntity = {
      id: uuidv4(),
      account: account.id,
      date: item.date,
      amount,
      category: category?.id,
      notes: item.notes || undefined,
      cleared: item.cleared ?? false,
      sort_order: now - index,
    };
    if (item.splits) {
      makeLines(context, transaction, item.splits, account, where);
    }
    if (!args.allow_duplicates) {
      const same = await db.all<{ id: string }>(
        `SELECT id FROM v_transactions_internal_alive
         WHERE account = ? AND amount = ? AND is_child = 0
           AND date BETWEEN ? AND ? LIMIT 3`,
        [
          account.id,
          amount,
          db.toDateRepr(monthUtils.subDays(item.date, 3)),
          db.toDateRepr(monthUtils.addDays(item.date, 3)),
        ],
      );
      duplicates.push(...same.map(row => row.id));
    }
    touched.push(account.id, ...(target ? [target.id] : []));
    plans.push({ item, account, target, transaction });
  }

  if (duplicates.length > 0) {
    const found = await describeTransactions(context, [...new Set(duplicates)]);
    throw new AiToolError(
      `Nothing was added: these look like the same purchase, already there. Use update_transactions to sort or split them. If the user says they are different, send allow_duplicates. ${JSON.stringify(found)}`,
    );
  }

  const [first] = plans;
  const summary =
    plans.length > 1
      ? `Added ${plans.length} transactions`
      : first.target
        ? `Added a transfer of ${accountMoney(context, first.account, Math.abs(first.transaction.amount))} between ${first.account.name} and ${first.target.name}`
        : `Added ${first.item.payee || 'a transaction'}, ${accountMoney(context, first.account, first.transaction.amount)}, to ${first.account.name}` +
          (first.item.splits
            ? `, split over ${categoryList(context, first.item.splits)}`
            : '');

  const accounts = new Map((await db.getAccounts()).map(row => [row.id, row]));
  const done = await change({ summary, accounts: touched }, async () => {
    const getPayee = payeeMaker();
    const added: TransactionEntity[] = [];
    for (const { item, account, target, transaction } of plans) {
      transaction.payee = target
        ? await transferPayee(target)
        : item.payee?.trim()
          ? await getPayee(item.payee)
          : undefined;
      if (item.splits) {
        const parent = { ...transaction, is_parent: true };
        added.push(
          ...ungroupTransaction(
            recalculateSplit({
              ...parent,
              subtransactions: makeLines(
                context,
                parent,
                item.splits,
                account,
                'splits',
              ),
            }),
          ),
        );
        continue;
      }
      if (!target) {
        const ruled = await runRules({ ...transaction }, accounts);
        // The user's own rules know where this shop usually goes
        if (
          !transaction.category &&
          !account.offbudget &&
          context.categories.has(ruled?.category ?? '')
        ) {
          transaction.category = ruled?.category;
        }
        // It pays a bill: without the link that bill would be paid again. A
        // rule that also changes who was paid (Pay in N) does more than link.
        if (ruled?.schedule && ruled.payee === transaction.payee) {
          transaction.schedule = ruled.schedule;
        }
      }
      added.push(transaction);
    }
    await batchUpdateTransactions({ added, detectOrphanPayees: false });
  });
  return {
    change: done,
    result: {
      done: summary,
      ...(await leftToAssign()),
      transactions: await describeTransactions(
        context,
        plans.map(({ transaction }) => transaction.id),
      ),
    },
  };
}

export type UpdateArgs = {
  transactions: Array<{
    id: string;
    category?: string | null;
    payee?: string;
    transfer_to?: string;
    notes?: string;
    date?: string;
    amount?: number;
    cleared?: boolean;
    splits?: SplitLine[];
  }>;
};

export type Loaded = {
  row: TransactionEntity;
  /** The whole split it belongs to: the parent, then its lines. */
  split: TransactionEntity[];
  payeeName: string | null;
  transferAccount: string | null;
};

/** One transaction the AI may see, by its id. */
export async function getLoaded(
  context: AiContext,
  id: string,
): Promise<Loaded> {
  const found = (await loadTransactions([id])).get(id);
  // The same words for a hidden account, so nothing leaks
  if (!found || context.accounts.get(found.row.account)?.isHidden !== false) {
    throw new AiToolError(
      `Transaction ${id} does not exist. Use the ids list_transactions gives.`,
    );
  }
  return found;
}

/** Whether money can go from an account, or between two of them. */
export function checkMayMove(account: AiAccount, target: AiAccount | null) {
  if (account.closed) throw new AiToolError(`"${account.name}" is closed.`);
  if (target && (target.id === account.id || target.closed)) {
    throw new AiToolError('A transfer goes to another open account.');
  }
}

async function loadTransactions(ids: string[]): Promise<Map<string, Loaded>> {
  const loaded = new Map<string, Loaded>();
  const payees = new Map(
    (await db.getPayees()).map(payee => [payee.id, payee]),
  );
  for (const id of ids) {
    const rows: TransactionEntity[] = await db.selectWithSchema(
      'transactions',
      `SELECT * FROM v_transactions_internal_alive
       WHERE IFNULL(parent_id, id) = (
         SELECT IFNULL(parent_id, id) FROM v_transactions_internal_alive
         WHERE id = ?)
       ORDER BY is_child, sort_order DESC, id`,
      [id],
    );
    const row = rows.find(each => each.id === id);
    if (!row) continue;
    const payee = row.payee ? payees.get(row.payee) : undefined;
    loaded.set(id, {
      row,
      split: rows,
      payeeName: payee?.transfer_acct ? 'a transfer' : payee?.name || null,
      transferAccount: payee?.transfer_acct ?? null,
    });
  }
  return loaded;
}

function refuseFields(
  item: UpdateArgs['transactions'][number],
  allowed: string[],
  message: string,
) {
  const wrong = Object.keys(item).filter(
    key => key !== 'id' && !allowed.includes(key),
  );
  if (wrong.length > 0) {
    throw new AiToolError(`${message} (${wrong.join(', ')} not allowed)`);
  }
}

export async function updateTransactions(context: AiContext, args: UpdateArgs) {
  const loaded = await loadTransactions(args.transactions.map(({ id }) => id));
  const seen = new Set<string>();
  const touched: string[] = [];

  for (const item of args.transactions) {
    const where = `Transaction ${item.id}`;
    const found = loaded.get(item.id);
    const account = found && context.accounts.get(found.row.account);
    // The same words for a hidden account, so nothing leaks
    if (!found || !account || account.isHidden) {
      throw new AiToolError(
        `${where} does not exist. Use the ids list_transactions gives.`,
      );
    }
    const { row, split, transferAccount } = found;
    // Several lines of one split may be sorted in one call, but not together
    // with the split itself
    const clashes = row.is_child ? [row.id, split[0].id] : split.map(t => t.id);
    if (clashes.some(id => seen.has(id))) {
      throw new AiToolError(
        `${where} is in this call twice, or together with its own lines.`,
      );
    }
    seen.add(item.id);
    touched.push(account.id);
    if (Object.keys(item).length < 2) {
      throw new AiToolError(`${where}: nothing to change was given.`);
    }
    if (row.is_child) {
      refuseFields(
        item,
        ['category', 'notes'],
        `${where} is a line of a split: only its category and notes can change. For other amounts, send "splits" for ${split[0].id}.`,
      );
    }
    if (transferAccount) {
      const other = context.accounts.get(transferAccount);
      const canHaveCategory = !account.offbudget && other?.offbudget === 1;
      refuseFields(
        item,
        ['notes', 'cleared', ...(canHaveCategory ? ['category'] : [])],
        `${where} is a transfer to ${other && !other.isHidden ? other.name : HIDDEN_NAME}.`,
      );
    }
    if (row.reconciled) {
      refuseFields(
        item,
        ['category', 'notes', 'splits'],
        `${where} is locked: the user checked it against the bank.`,
      );
    }
    if (item.transfer_to) {
      const target = findAccount(context, item.transfer_to);
      if (target.id === account.id || target.closed) {
        throw new AiToolError(
          `${where}: a transfer goes to another open account.`,
        );
      }
      if (item.payee || item.splits || row.is_parent) {
        throw new AiToolError(
          `${where}: a transfer has no payee and no splits.`,
        );
      }
      if (item.category && !target.offbudget) {
        throw new AiToolError(
          `${where}: a transfer between two budget accounts has no category; the money stays in the budget.`,
        );
      }
      touched.push(target.id);
    }
    if (item.category !== undefined) {
      if (account.offbudget) {
        throw new AiToolError(
          `${where} is in "${account.name}", which is only followed, so it has no category.`,
        );
      }
      if (row.is_parent || item.splits) {
        throw new AiToolError(
          `${where} is split: give its lines a category instead.`,
        );
      }
      if (item.category !== null) findCategory(context, item.category);
    }
    if (item.date) checkDate(item.date, where);
    const amount =
      item.amount == null ? row.amount : toCents(item.amount, 'amount');
    if (amount === 0) throw new AiToolError(`${where}: the amount is 0.`);
    if (item.splits) {
      makeLines(context, { ...row, amount }, item.splits, account, where);
      if (split.some(each => each.is_child && each.transfer_id)) {
        throw new AiToolError(
          `${where} has a transfer among its lines, so it can only be split again in GuapWise.`,
        );
      }
    } else if (row.is_parent && amount !== row.amount) {
      throw new AiToolError(
        `${where} is split: send "splits" with the new amount.`,
      );
    }
  }

  const summary = describeUpdate(context, args, loaded);
  const done = await change({ summary, accounts: touched }, async () => {
    const getPayee = payeeMaker();
    const added: TransactionEntity[] = [];
    const updated: Array<{ id: string } & Partial<TransactionEntity>> = [];
    const deleted: Array<{ id: string }> = [];
    for (const item of args.transactions) {
      const found = loaded.get(item.id);
      if (!found) continue;
      const { row, split } = found;
      const account = findAccount(context, row.account);
      const payee = item.transfer_to
        ? await transferPayee(findAccount(context, item.transfer_to))
        : item.payee?.trim()
          ? await getPayee(item.payee)
          : row.payee;
      const next: TransactionEntity = {
        ...row,
        payee,
        category:
          item.category === undefined
            ? row.category
            : item.category === null
              ? undefined
              : findCategory(context, item.category).id,
        notes: item.notes ?? row.notes,
        date: item.date ?? row.date,
        amount:
          item.amount == null ? row.amount : toCents(item.amount, 'amount'),
        cleared: item.cleared ?? row.cleared,
      };
      if (item.splits) {
        deleted.push(
          ...split.filter(each => each.is_child).map(({ id }) => ({ id })),
        );
        added.push(...makeLines(context, next, item.splits, account, row.id));
        updated.push({
          id: row.id,
          is_parent: true,
          category: undefined,
          payee: next.payee,
          notes: next.notes,
          date: next.date,
          amount: next.amount,
          cleared: next.cleared,
          error: null,
        });
      } else if (row.is_child) {
        updated.push({
          id: row.id,
          category: next.category,
          notes: next.notes,
        });
      } else {
        const { diff } = updateTransaction(split, next);
        updated.push(
          ...diff.updated.flatMap(({ id, ...fields }) =>
            id ? [{ id, ...fields }] : [],
          ),
        );
      }
    }
    await batchUpdateTransactions({
      added,
      deleted,
      updated: updated.map(fields =>
        'category' in fields
          ? {
              ...fields,
              // Only null clears it, which the type does not know
              category: (fields.category ??
                null) as TransactionEntity['category'],
            }
          : fields,
      ),
      detectOrphanPayees: false,
    });
    // A refund follows the payments it was made of
    await settleRefunds(
      args.transactions.flatMap(({ id, amount }) =>
        amount == null ? [] : [id],
      ),
    );
  });
  const ids = args.transactions.map(({ id }) => {
    const found = loaded.get(id);
    return found ? found.split[0].id : id;
  });
  return {
    change: done,
    result: {
      done: summary,
      ...(await leftToAssign()),
      transactions: await describeTransactions(context, [...new Set(ids)]),
    },
  };
}

function describeUpdate(
  context: AiContext,
  { transactions }: UpdateArgs,
  loaded: Map<string, Loaded>,
): string {
  if (transactions.length > 1) {
    const onlySorted = transactions.every(item =>
      Object.keys(item).every(key => key === 'id' || key === 'category'),
    );
    const splits = transactions.filter(item => item.splits).length;
    return (
      `${onlySorted ? 'Sorted' : 'Edited'} ${transactions.length} transactions` +
      (splits > 0 ? `, ${splits} of them split` : '')
    );
  }
  const [item] = transactions;
  const found = loaded.get(item.id);
  const account = found && context.accounts.get(found.row.account);
  const what =
    found && account
      ? `${found.payeeName ?? 'a transaction'}, ${accountMoney(context, account, found.row.amount)} on ${monthUtils.format(found.row.date, 'd MMM yyyy')},`
      : 'a transaction';
  if (item.splits) {
    return `Split ${what} over ${categoryList(context, item.splits)}`;
  }
  if (item.transfer_to) {
    return `Made ${what} a transfer with ${findAccount(context, item.transfer_to).name}`;
  }
  if (item.category) {
    return `Put ${what} in ${findCategory(context, item.category).name}`;
  }
  const fields = Object.keys(item).filter(key => key !== 'id');
  return `Edited ${what} (${fields.join(', ')})`;
}

export type RemoveArgs = { ids: string[]; confirmed?: boolean };

/** Takes out payments that should not be there, such as doubles. */
export async function removeTransactions(context: AiContext, args: RemoveArgs) {
  const ids = [...new Set(args.ids)];
  const plans = await listPayInNPlans();
  const deleted: Array<{ id: string }> = [];
  const touched: string[] = [];
  for (const id of ids) {
    const { row, split, transferAccount } = await getLoaded(context, id);
    const where = `Transaction ${id}`;
    if (row.is_child) {
      throw new AiToolError(
        `${where} is a line of a split. Send new "splits" for ${split[0].id} with update_transactions instead.`,
      );
    }
    if (split.some(each => each.reconciled)) {
      throw new AiToolError(
        `${where} is locked: the user checked it against the bank. Only they can remove it, in GuapWise.`,
      );
    }
    if (
      plans.some(({ plan }) =>
        [plan.purchaseId, plan.firstPaymentId].includes(id),
      )
    ) {
      throw new AiToolError(
        `${where} is what a Pay in N plan was made from, so it stays.`,
      );
    }
    touched.push(row.account);
    if (transferAccount) {
      const other = context.accounts.get(transferAccount);
      const half = row.transfer_id
        ? await db.first<{ reconciled: number }>(
            'SELECT reconciled FROM v_transactions_internal_alive WHERE id = ?',
            [row.transfer_id],
          )
        : null;
      if (other?.isHidden || half?.reconciled) {
        throw new AiToolError(
          `${where} is a transfer whose other side can't be removed.`,
        );
      }
      touched.push(transferAccount);
    }
    deleted.push(...split.map(each => ({ id: each.id })));
  }
  const gone = await describeTransactions(context, ids);
  const summary =
    ids.length === 1
      ? `Removed ${[gone[0]?.payee ?? 'a transaction', gone[0]?.amount, gone[0]?.date].join(', ')}`
      : `Removed ${ids.length} transactions`;
  if (!args.confirmed) {
    return askFirst(summary, {
      transactions: gone,
      careful: 'The other side of a transfer goes too.',
    });
  }
  const done = await change({ summary, accounts: touched }, async () => {
    await batchUpdateTransactions({ deleted, detectOrphanPayees: false });
    await settleRefunds([]);
  });
  return { change: done, result: { done: summary, ...(await leftToAssign()) } };
}

export async function leftToAssign() {
  const left = await unassignedNow();
  return {
    unassigned_now: toAmount(left),
    ...(left < 0
      ? {
          warning:
            'More is assigned than there is money. Tell the user, and help take some back.',
        }
      : {}),
  };
}

export type AssignArgs = {
  month: string;
  how: 'set' | 'add';
  categories: Array<{ category: string; amount: number }>;
};

export async function assignMoney(context: AiContext, args: AssignArgs) {
  const { month } = args;
  await readyMonth(month);
  const amounts = new Map<string, number>();
  for (const item of args.categories) {
    const category = findExpenseCategory(context, item.category);
    if (amounts.has(category.id)) {
      throw new AiToolError(`"${category.name}" is in this call twice.`);
    }
    const amount = toCents(item.amount);
    amounts.set(
      category.id,
      args.how === 'add'
        ? cell(month, `budget-${category.id}`) + amount
        : amount,
    );
  }
  const names = [...amounts.keys()].map(
    id => context.categories.get(id)?.name ?? '',
  );
  const [only] = amounts.values();
  const summary =
    amounts.size === 1
      ? `Set ${names[0]} to ${money(only, context.currency)} assigned in ${monthName(month)}`
      : `Assigned money to ${amounts.size} categories in ${monthName(month)}`;
  const done = await change({ summary }, async () => {
    await batchMessages(async () => {
      for (const [category, amount] of amounts) {
        await setBudget({ category, month, amount });
      }
    });
  });
  return {
    change: done,
    result: {
      done: summary,
      ...(await leftToAssign()),
      categories: [...amounts.keys()].map((id, index) => ({
        name: names[index],
        assigned: toAmount(cell(month, `budget-${id}`)),
        available: toAmount(cell(month, `leftover-${id}`)),
      })),
    },
  };
}

export type MoveArgs = {
  month: string;
  from: string;
  to: string;
  amount: number;
};

export async function moveMoney(context: AiContext, args: MoveArgs) {
  const { month } = args;
  await readyMonth(month);
  const amount = toCents(args.amount);
  const side = (name: string) =>
    name.trim().toLowerCase() === 'unassigned'
      ? null
      : findExpenseCategory(context, name);
  const from = side(args.from);
  const to = side(args.to);
  if (from?.id === to?.id) {
    throw new AiToolError('Both sides are the same.');
  }
  const available = from
    ? cell(month, `leftover-${from.id}`)
    : await unassignedNow();
  if (amount > available) {
    throw new AiToolError(
      `Only ${money(Math.max(0, available), context.currency)} is available in ${from ? `${from.name} in ${monthName(month)}` : 'Unassigned'}.`,
    );
  }
  const summary = `Moved ${money(amount, context.currency)} from ${from?.name ?? 'Unassigned'} to ${to?.name ?? 'Unassigned'} in ${monthName(month)}`;
  const done = await change({ summary }, async () => {
    if (from) {
      await transferCategory({
        month,
        amount,
        from: from.id,
        to: to?.id ?? 'to-budget',
        currencyCode: context.currency,
      });
    } else if (to) {
      await setBudget({
        category: to.id,
        month,
        amount: cell(month, `budget-${to.id}`) + amount,
      });
    }
  });
  return {
    change: done,
    result: {
      done: summary,
      ...(await leftToAssign()),
      categories: [from, to].flatMap(category =>
        category
          ? [
              {
                name: category.name,
                assigned: toAmount(cell(month, `budget-${category.id}`)),
                available: toAmount(cell(month, `leftover-${category.id}`)),
              },
            ]
          : [],
      ),
    },
  };
}

export type TargetArgs = {
  category: string;
  remove?: boolean;
  amount?: number;
  frequency?: 'weekly' | 'monthly' | 'yearly' | 'by_date';
  behaviour?: 'set_aside' | 'refill' | 'balance';
  weekday?: number;
  every_weeks?: number;
  day?: number;
  due?: string;
  repeat_months?: number;
  monthly_limit?: number;
};

const FREQUENCY_FIELDS = {
  weekly: ['weekday', 'every_weeks', 'due'],
  monthly: ['day'],
  yearly: ['due'],
  by_date: ['due', 'repeat_months'],
};

function makeTarget(args: TargetArgs, from: string | null): GwTarget {
  const { frequency, behaviour = 'set_aside' } = args;
  if (args.amount == null || !frequency) {
    throw new AiToolError('A target needs an amount and a frequency.');
  }
  const allowed = FREQUENCY_FIELDS[frequency];
  for (const field of [
    'weekday',
    'every_weeks',
    'day',
    'due',
    'repeat_months',
  ] as const) {
    if (args[field] != null && !allowed.includes(field)) {
      throw new AiToolError(`A ${frequency} target has no ${field}.`);
    }
  }
  if (behaviour === 'balance' && frequency !== 'by_date') {
    throw new AiToolError(
      'A balance to build up uses by_date, with or without a due date.',
    );
  }
  if (args.monthly_limit != null && behaviour !== 'refill') {
    throw new AiToolError('Only a refill target has a monthly_limit.');
  }
  const every = args.every_weeks ?? 1;
  if (frequency === 'weekly' && every > 1 && !args.due) {
    throw new AiToolError(
      'Every few weeks needs "due": one of the days it is due.',
    );
  }
  if (frequency === 'weekly' && every === 1 && args.weekday == null) {
    throw new AiToolError('A weekly target needs its weekday (0 is Sunday).');
  }
  if (
    !args.due &&
    (frequency === 'yearly' ||
      (frequency === 'by_date' && behaviour !== 'balance'))
  ) {
    throw new AiToolError(`A ${frequency} target needs its due date.`);
  }
  if (args.repeat_months != null && !args.due) {
    throw new AiToolError('repeat_months needs a due date to start from.');
  }
  return {
    amount: toCents(args.amount),
    cadence: frequency === 'by_date' ? 'custom' : frequency,
    mode: behaviour === 'set_aside' ? 'set-aside' : behaviour,
    ...(frequency === 'weekly'
      ? {
          weekday:
            every > 1 && args.due
              ? monthUtils.parseDate(args.due).getDay()
              : args.weekday,
          every,
          anchor: every > 1 ? args.due : null,
        }
      : {}),
    ...(frequency === 'monthly' ? { day: args.day ?? null } : {}),
    ...(frequency === 'yearly' || frequency === 'by_date'
      ? { due: args.due ?? null }
      : {}),
    repeat: args.repeat_months
      ? { every: args.repeat_months, unit: 'month' }
      : null,
    cap: args.monthly_limit ? toCents(args.monthly_limit) : null,
    from,
  };
}

export async function setTarget(context: AiContext, args: TargetArgs) {
  const month = monthUtils.currentMonth();
  await readyMonth(month);
  const category = findExpenseCategory(context, args.category);
  const targets = await getCategoryTargets(category.id);
  const current = targetForMonth(targets, month);
  if (args.remove && !current) {
    throw new AiToolError(`"${category.name}" has no target this month.`);
  }
  const next = args.remove
    ? null
    : makeTarget(args, current ? (current.from ?? null) : month);
  const summary = next
    ? `Set a target of ${money(next.amount, context.currency)} for ${category.name}`
    : `Removed the target of ${category.name}`;
  const done = await change({ summary }, async () =>
    saveTarget({
      categoryId: category.id,
      value: serializeTargets(replaceTarget(targets, current, next)),
      month,
    }),
  );
  return {
    change: done,
    result: {
      done: summary,
      ...(next ? { target: describeTarget(next) } : {}),
    },
  };
}
