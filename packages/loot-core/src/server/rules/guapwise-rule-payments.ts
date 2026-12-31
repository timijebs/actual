/**
 * GuapWise: the payments already in the budget that a plain rule fits, and
 * changing them along with the rule.
 */
import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { batchUpdateTransactions } from '#server/transactions';
import { conditionsToAQL } from '#server/transactions/transaction-rules';
import { q } from '#shared/query';
import type { RuleEntity, TransactionEntity } from '#types/models';

/**
 * Which payments a rule changes when it is saved: only new ones, also those
 * without a category, or also every one that fits.
 */
export type RuleReach = 'new' | 'empty' | 'all';

export type RulePayments = {
  /** How many payments fit. */
  total: number;
  /** How many of them the rule would change. */
  different: number;
  /** How many of them have no category yet. */
  empty: number;
  /** How many of them carry another payee name than the rule gives. */
  misnamed: number;
  latest: Array<
    Pick<TransactionEntity, 'id' | 'date' | 'amount' | 'payee' | 'category'>
  >;
};

type PlainRule = Pick<RuleEntity, 'conditions' | 'actions'>;

type Payment = TransactionEntity & {
  'account.offbudget': boolean;
};

const LATEST = 4;

function readActions(rule: PlainRule) {
  const valueOf = (field: string): string | null => {
    const action = rule.actions.find(
      each => each.op === 'set' && each.field === field,
    );
    return action?.op === 'set' && typeof action.value === 'string'
      ? action.value
      : null;
  };
  return { category: valueOf('category'), payee: valueOf('payee') };
}

async function loadPayments(rule: PlainRule): Promise<Payment[]> {
  const { filters, errors } = conditionsToAQL(rule.conditions);
  if (filters.length === 0 || errors.length > 0) {
    return [];
  }
  const { data } = await aqlQuery(
    q('transactions')
      .filter({ $and: filters })
      .select(['*', 'account.offbudget'])
      .options({ splits: 'all' }),
  );
  return data;
}

/** Transfers and opening balances have no category to fill in. */
function takesCategory(payment: Payment) {
  return (
    !payment.is_parent &&
    !payment.starting_balance_flag &&
    !payment['account.offbudget'] &&
    (payment.transfer_id == null || payment.category != null)
  );
}

function takesPayee(payment: Payment) {
  return !payment.starting_balance_flag && payment.transfer_id == null;
}

async function sortPayments(rule: PlainRule) {
  const { category, payee } = readActions(rule);
  const payments = await loadPayments(rule);
  const categoryIds = new Set(
    (await db.getCategories()).map(({ id }: { id: string }) => id),
  );
  // Renaming to an account would make the other half of a transfer for each
  // one, next to the one that is there already
  const isTransferName =
    payee != null && (await db.getPayee(payee))?.transfer_acct != null;
  // A category deleted since then counts as none
  const isEmpty = (payment: Payment) =>
    payment.category == null || !categoryIds.has(payment.category);

  return {
    payments,
    toFill: payments.filter(
      payment => category != null && takesCategory(payment) && isEmpty(payment),
    ),
    toSort: payments.filter(
      payment =>
        category != null &&
        takesCategory(payment) &&
        payment.category !== category,
    ),
    toRename: payments.filter(
      payment =>
        payee != null &&
        !isTransferName &&
        takesPayee(payment) &&
        payment.payee !== payee,
    ),
  };
}

export async function findRulePayments(rule: PlainRule): Promise<RulePayments> {
  const { payments, toFill, toSort, toRename } = await sortPayments(rule);
  // A split payment is one payment to the user, not one for each part
  const wholes = new Set(
    payments.map(
      payment => (payment.is_child && payment.parent_id) || payment.id,
    ),
  );
  const shown = payments
    .filter(payment => !payment.is_parent)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, LATEST);

  return {
    total: wholes.size,
    different: new Set([...toSort, ...toRename].map(({ id }) => id)).size,
    empty: toFill.length,
    misnamed: toRename.length,
    latest: shown.map(({ id, date, amount, payee, category }) => ({
      id,
      date,
      amount,
      payee,
      category,
    })),
  };
}

/** Changes the payments already there. Returns how many it changed. */
export async function applyRuleToPayments(
  rule: PlainRule,
  reach: RuleReach,
): Promise<number> {
  if (reach === 'new') {
    return 0;
  }
  const { category, payee } = readActions(rule);
  const { toFill, toSort, toRename } = await sortPayments(rule);
  const changes = new Map<string, Partial<TransactionEntity>>();
  for (const { id } of reach === 'all' ? toSort : toFill) {
    changes.set(id, { category: category ?? undefined });
  }
  for (const { id } of reach === 'all' ? toRename : []) {
    changes.set(id, { ...changes.get(id), payee });
  }
  if (changes.size > 0) {
    await batchUpdateTransactions({
      updated: [...changes].map(([id, change]) => ({ ...change, id })),
      // The user just chose this name, so don't ask what to do with the old one
      detectOrphanPayees: false,
    });
  }
  return changes.size;
}
