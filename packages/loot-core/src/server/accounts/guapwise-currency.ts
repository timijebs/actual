// GuapWise: accounts kept in another currency than the budget.
//
// The rules live in shared/guapwise-currency.ts. Here the server reads each
// account's currency and the saved rates, so transfers between accounts in
// two currencies get the right amount on each side, and an account's past
// amounts can be turned into its new currency in one undoable step.
import * as connection from '#platform/server/connection';
import * as db from '#server/db';
import { batchUpdateTransactions } from '#server/transactions';
import {
  accountCurrency,
  budgetCurrency,
  currencyRateOn,
} from '#server/transactions/guapwise-transfer-currency';
import {
  ACCOUNT_CURRENCY_PREF,
  convertAmount,
  readAccountCurrency,
} from '#shared/guapwise-currency';
import type { AccountCurrency } from '#shared/guapwise-currency';

type AmountRow = {
  id: string;
  amount: number;
  date: number;
  isParent: number | null;
  isChild: number | null;
  parent_id: string | null;
};

/**
 * Turns every amount already in an account from one currency into another
 * at each day's rate, for an account whose currency was just changed and
 * whose past amounts were typed in the old one. Split parents become the
 * sum of their converted parts, so they still add up. Transfers keep the
 * other side as it is: those amounts were right in their own currency.
 */
async function convertAmounts(
  accountId: string,
  from: AccountCurrency | null,
  to: AccountCurrency | null,
): Promise<{ id: string; amount: number }[] | null> {
  const rows = await db.all<AmountRow>(
    `SELECT id, amount, date, isParent, isChild, parent_id FROM transactions
     WHERE acct = ? AND tombstone = 0`,
    [accountId],
  );

  const updated: { id: string; amount: number }[] = [];
  const childSums = new Map<string, number>();
  for (const row of rows) {
    if (row.isParent) continue;
    const day = db.fromDateRepr(row.date);
    const [fromRate, toRate] = await Promise.all([
      currencyRateOn(from, day),
      currencyRateOn(to, day),
    ]);
    if (fromRate == null || toRate == null) return null;
    const amount = convertAmount(row.amount, fromRate, toRate);
    if (row.isChild && row.parent_id) {
      childSums.set(
        row.parent_id,
        (childSums.get(row.parent_id) ?? 0) + amount,
      );
    }
    if (amount !== row.amount) updated.push({ id: row.id, amount });
  }
  for (const row of rows) {
    if (!row.isParent) continue;
    const amount = childSums.get(row.id);
    if (amount != null && amount !== row.amount) {
      updated.push({ id: row.id, amount });
    }
  }

  return updated;
}

/**
 * Sets the currency an account holds, and when asked turns the amounts
 * already in it into the new currency, as one change that undo reverses.
 * `value` is the saved setting ('' for the budget's own currency).
 */
export async function setAccountCurrency({
  accountId,
  value,
  convert,
}: {
  accountId: string;
  value: string;
  convert: boolean;
}): Promise<{ converted: number } | { error: 'no-rate' }> {
  const base = await budgetCurrency();
  const from = await accountCurrency(accountId);
  const to = readAccountCurrency(value, base);
  let updated: { id: string; amount: number }[] = [];
  if (convert && (from?.code ?? '') !== (to?.code ?? '')) {
    const result = await convertAmounts(accountId, from, to);
    if (result == null) return { error: 'no-rate' };
    updated = result;
  }
  await db.update('preferences', {
    id: `${ACCOUNT_CURRENCY_PREF}${accountId}`,
    value,
  });

  if (updated.length > 0) {
    await batchUpdateTransactions({
      updated,
      runTransfers: false,
      detectOrphanPayees: false,
    });
  }
  // Registers and settings listen for outside changes only, so tell them.
  connection.send('sync-event', {
    type: 'success',
    tables: ['transactions', 'preferences', 'prefs'],
    syncDisabled: false,
  });
  return { converted: updated.length };
}
