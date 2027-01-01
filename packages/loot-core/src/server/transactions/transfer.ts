// @ts-strict-ignore
import * as db from '#server/db';
import { tidyPayeeName } from '#shared/guapwise-smart-sync';
import * as monthUtils from '#shared/months';

import {
  accountCurrency,
  transferAmountFor,
} from './guapwise-transfer-currency';
import { runRules } from './transaction-rules';

async function getPayee(acct) {
  return db.first<db.DbPayee>('SELECT * FROM payees WHERE transfer_acct = ?', [
    acct,
  ]);
}

export async function getTransferredAccount(transaction) {
  if (transaction.payee) {
    const result = await db.first<Pick<db.DbViewPayee, 'transfer_acct'>>(
      'SELECT transfer_acct FROM v_payees WHERE id = ?',
      [transaction.payee],
    );

    return result?.transfer_acct || null;
  }
  return null;
}

async function clearCategory(transaction, transferAcct) {
  const { offbudget: fromOffBudget } = await db.first<
    Pick<db.DbAccount, 'offbudget'>
  >('SELECT offbudget FROM accounts WHERE id = ?', [transaction.account]);
  const { offbudget: toOffBudget } = await db.first<
    Pick<db.DbAccount, 'offbudget'>
  >('SELECT offbudget FROM accounts WHERE id = ?', [transferAcct]);

  // If the transfer is between two on budget or two off budget accounts,
  // we should clear the category, because the category is not relevant
  if (fromOffBudget === toOffBudget) {
    await db.updateTransaction({ id: transaction.id, category: null });
    if (transaction.transfer_id) {
      await db.updateTransaction({
        id: transaction.transfer_id,
        category: null,
      });
    }
    return true;
  }
  return false;
}

/**
 * GuapWise: the other half of a transfer when the bank already brought it
 * into the other account: the opposite amount within a week, not a transfer
 * or split yet. The closest date wins. Only bank entries, as in YNAB: a
 * pretend or hand-made entry is never taken over.
 */
async function findTransferCounterpart(
  transaction,
  transferredAccount,
  otherAmount: number | null,
) {
  if (!transaction.amount || !transaction.date || !transaction.id) {
    return null;
  }
  const expected = otherAmount ?? -transaction.amount;
  // Between two currencies the bank's own rate decides what arrived, so it
  // only has to be close to what the daily rate says
  const spread = otherAmount == null ? 0 : Math.abs(otherAmount) * 0.1;
  const from = db.toDateRepr(monthUtils.subDays(transaction.date, 7));
  const to = db.toDateRepr(monthUtils.addDays(transaction.date, 7));
  return db.first<{ id: string }>(
    `SELECT t.id FROM transactions t
     LEFT JOIN payee_mapping pm ON pm.id = t.description
     LEFT JOIN payees p ON p.id = pm.targetId
     WHERE t.acct = ? AND t.tombstone = 0 AND t.id != ?
       AND t.amount BETWEEN ? AND ? AND t.date BETWEEN ? AND ?
       AND t.transferred_id IS NULL AND t.financial_id IS NOT NULL
       AND COALESCE(t.isParent, 0) = 0 AND COALESCE(t.isChild, 0) = 0
       AND COALESCE(t.starting_balance_flag, 0) = 0
       AND p.transfer_acct IS NULL
     ORDER BY ABS(julianday(substr(t.date, 1, 4) || '-' || substr(t.date, 5, 2)
                  || '-' || substr(t.date, 7, 2)) - julianday(?)),
              ABS(t.amount - ?), t.sort_order DESC
     LIMIT 1`,
    [
      transferredAccount,
      transaction.id,
      expected - spread,
      expected + spread,
      from,
      to,
      transaction.date,
      expected,
    ],
  );
}

export async function addTransfer(transaction, transferredAccount) {
  if (transaction.is_parent) {
    // For split transactions, we should create transfers using child transactions.
    // This is to ensure that the amounts received by the transferred account
    // reflects the amounts in the child transactions and not the parent transaction
    // amount which is the total amount.
    return null;
  }

  const { id: fromPayee } = await db.first<Pick<db.DbPayee, 'id'>>(
    'SELECT id FROM payees WHERE transfer_acct = ?',
    [transaction.account],
  );

  // GuapWise: when the other side is already there (for example the bank
  // brought in both halves of a transfer between two linked accounts), link
  // to it instead of adding a second copy, like YNAB matches transfers.
  const otherAmount = await transferAmountFor(
    transaction.account,
    transferredAccount,
    -transaction.amount,
    transaction.date,
  );
  const counterpart = await findTransferCounterpart(
    transaction,
    transferredAccount,
    otherAmount,
  );
  if (counterpart) {
    await db.updateTransaction({
      id: counterpart.id,
      payee: fromPayee,
      transfer_id: transaction.id,
    });
    await db.updateTransaction({
      id: transaction.id,
      transfer_id: counterpart.id,
    });
    const categoryCleared = await clearCategory(
      { ...transaction, transfer_id: counterpart.id },
      transferredAccount,
    );
    return {
      id: transaction.id,
      transfer_id: counterpart.id,
      ...(categoryCleared ? { category: null } : {}),
    };
  }

  const transferTransaction = {
    // GuapWise: when two devices add the same payment, its other half is the
    // same one too
    id: await db.newTransactionId(['transfer', transaction.id]),
    account: transferredAccount,
    // GuapWise: in the other account's own currency when it has another.
    amount: otherAmount ?? -transaction.amount,
    payee: fromPayee,
    date: transaction.date,
    transfer_id: transaction.id,
    notes: transaction.notes || null,
    schedule: transaction.schedule,
    cleared: false,
  };
  const { notes, cleared, schedule } = await runRules(transferTransaction);
  const matchedSchedule = schedule ?? transaction.schedule;

  const id = await db.insertTransaction({
    ...transferTransaction,
    notes,
    cleared,
    schedule: matchedSchedule,
  });

  await db.updateTransaction({
    id: transaction.id,
    transfer_id: id,
    ...(matchedSchedule ? { schedule: matchedSchedule } : {}),
  });
  const categoryCleared = await clearCategory(transaction, transferredAccount);

  return {
    id: transaction.id,
    transfer_id: id,
    ...(categoryCleared ? { category: null } : {}),
  };
}

export async function removeTransfer(transaction) {
  const transferTrans = await db.getTransaction(transaction.transfer_id);

  // Perform operations on the transfer transaction only
  // if it is found. For example: when users delete both
  // (in & out) transfer transactions at the same time -
  // transfer transaction will not be found.
  if (transferTrans) {
    if (transferTrans.is_child) {
      // If it's a child transaction, we don't delete it because that
      // would invalidate the whole split transaction. Instead of turn
      // it into a normal transaction
      await db.updateTransaction({
        id: transaction.transfer_id,
        transfer_id: null,
        payee: null,
      });
    } else {
      await db.deleteTransaction({ id: transaction.transfer_id });
    }
  }
  await db.updateTransaction({ id: transaction.id, transfer_id: null });
  return { id: transaction.id, transfer_id: null };
}

/**
 * GuapWise: unlinks a transfer whose other half came from the bank. That
 * entry really happened, so it stays as an ordinary entry under the bank's
 * own name instead of being deleted with the link.
 */
export async function releaseBankHalf(transaction, stillWith?: string) {
  const other = await db.getTransaction(transaction.transfer_id);
  if (
    !other ||
    other.imported_id == null ||
    other.is_child ||
    other.account === stillWith
  ) {
    return false;
  }
  const payee = other.imported_payee
    ? ((await db.getPayeeByName(tidyPayeeName(other.imported_payee))) ??
      (await db.getPayeeByName(other.imported_payee)))
    : null;
  await db.updateTransaction({
    id: other.id,
    transfer_id: null,
    payee: payee?.id ?? null,
  });
  await db.updateTransaction({ id: transaction.id, transfer_id: null });
  return true;
}

/**
 * GuapWise: before a bank entry is removed together with its bank link. If it
 * was half of a transfer, a half that came from another bank stays as an
 * ordinary entry; any other half goes with it.
 */
export async function onBankEntryRemoved(transaction) {
  if (transaction.transfer_id && !(await releaseBankHalf(transaction))) {
    await removeTransfer(transaction);
  }
}

/**
 * GuapWise: the other side's amount when the two accounts hold different
 * currencies. A change to what left moves the other side to that day's rate;
 * a change to what arrived is a correction of that side only, because the
 * bank decides what arrives.
 * Other edits (a note, a date) leave both amounts alone, unless the transfer
 * now goes to an account in another currency than before. Undefined means
 * "leave it"; null means the accounts share a currency.
 */
async function crossCurrencyAmount(transaction, transferredAccount, changed) {
  const otherAmount = await transferAmountFor(
    transaction.account,
    transferredAccount,
    -transaction.amount,
    transaction.date,
  );
  if (otherAmount == null) return null;
  const other = await db.getTransaction(transaction.transfer_id);
  if (other && other.account !== transferredAccount) {
    const [before, after] = await Promise.all([
      accountCurrency(other.account),
      accountCurrency(transferredAccount),
    ]);
    if (before?.code !== after?.code) return otherAmount;
  }
  const amountChanged = !changed || 'amount' in changed || 'account' in changed;
  if (!amountChanged || transaction.amount > 0) {
    return undefined;
  }
  return otherAmount;
}

export async function updateTransfer(
  transaction,
  transferredAccount,
  changed?: Record<string, unknown>,
) {
  const payee = await getPayee(transaction.account);
  const otherAmount = await crossCurrencyAmount(
    transaction,
    transferredAccount,
    changed,
  );

  await db.updateTransaction({
    id: transaction.transfer_id,
    account: transferredAccount,
    // Make sure to update the payee on the other side in case the
    // user moved this transaction into another account
    payee: payee.id,
    notes: transaction.notes,
    ...(otherAmount === undefined
      ? {}
      : { amount: otherAmount ?? -transaction.amount }),
    schedule: transaction.schedule,
  });

  const categoryCleared = await clearCategory(transaction, transferredAccount);
  if (categoryCleared) {
    return { id: transaction.id, category: null };
  }
}

export async function onInsert(transaction) {
  const transferredAccount = await getTransferredAccount(transaction);

  if (transferredAccount) {
    return addTransfer(transaction, transferredAccount);
  }
}

export async function onDelete(transaction) {
  if (transaction.transfer_id) {
    await removeTransfer(transaction);
  }
}

export async function onUpdate(transaction, changed?: Record<string, unknown>) {
  const transferredAccount = await getTransferredAccount(transaction);

  if (transaction.is_parent) {
    return removeTransfer(transaction);
  }

  if (transferredAccount && !transaction.transfer_id) {
    return addTransfer(transaction, transferredAccount);
  }

  if (!transferredAccount && transaction.transfer_id) {
    if (await releaseBankHalf(transaction)) {
      return { id: transaction.id, transfer_id: null };
    }
    return removeTransfer(transaction);
  }

  if (transferredAccount && transaction.transfer_id) {
    if (await releaseBankHalf(transaction, transferredAccount)) {
      return addTransfer(
        { ...transaction, transfer_id: null },
        transferredAccount,
      );
    }
    return updateTransfer(transaction, transferredAccount, changed);
  }
}
