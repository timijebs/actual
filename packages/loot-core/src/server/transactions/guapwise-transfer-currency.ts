// GuapWise: what an amount is worth in another account's currency, for
// transfers between accounts in two currencies (rules in
// shared/guapwise-currency.ts).
import * as db from '#server/db';
import {
  ACCOUNT_CURRENCY_PREF,
  accountRateOn,
  convertAmount,
  FX_RATES_PREF,
  readAccountCurrency,
  readFxTable,
} from '#shared/guapwise-currency';
import type { AccountCurrency } from '#shared/guapwise-currency';

async function readPref(id: string): Promise<string | null> {
  const row = await db.first<{ value: string }>(
    'SELECT value FROM preferences WHERE id = ?',
    [id],
  );
  return row?.value ?? null;
}

export async function budgetCurrency(): Promise<string> {
  return (await readPref('defaultCurrencyCode')) ?? '';
}

/** An account's own currency, or null when it uses the budget's. */
export async function accountCurrency(
  accountId: string,
): Promise<AccountCurrency | null> {
  const base = await budgetCurrency();
  if (!base) return null;
  return readAccountCurrency(
    await readPref(`${ACCOUNT_CURRENCY_PREF}${accountId}`),
    base,
  );
}

/**
 * The rate of a currency on a day, in units per one unit of the budget's
 * currency: 1 for the budget's own currency, null when no rate is known.
 */
export async function currencyRateOn(
  currency: AccountCurrency | null,
  day: string,
): Promise<number | null> {
  if (currency == null) return 1;
  const base = await budgetCurrency();
  const table = readFxTable(
    await readPref(`${FX_RATES_PREF}${currency.code}`),
    base,
  );
  return accountRateOn(currency, table, day);
}

/**
 * How a transfer's amount looks on the other side when the two accounts
 * hold different currencies: `amount` (as seen from the account it was
 * typed in) converted at that day's rate. Null when both accounts use the
 * same currency, or no rate is known, so the usual mirror amount applies.
 */
export async function transferAmountFor(
  fromAccountId: string,
  toAccountId: string,
  amount: number,
  day: string,
): Promise<number | null> {
  const [from, to] = await Promise.all([
    accountCurrency(fromAccountId),
    accountCurrency(toAccountId),
  ]);
  if ((from?.code ?? '') === (to?.code ?? '')) return null;
  const [fromRate, toRate] = await Promise.all([
    currencyRateOn(from, day),
    currencyRateOn(to, day),
  ]);
  if (fromRate == null || toRate == null) return null;
  return convertAmount(amount, fromRate, toRate);
}

/** Whether an account holds another currency than the budget. */
export async function isForeignAccount(accountId: string): Promise<boolean> {
  return (await accountCurrency(accountId)) != null;
}
