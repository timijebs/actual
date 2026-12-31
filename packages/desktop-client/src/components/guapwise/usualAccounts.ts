import type { AccountEntity } from '@actual-app/core/types/models';

import { useAccounts } from '#hooks/useAccounts';
import { saveSyncedPrefs } from '#prefs/prefsSlice';
import { useDispatch, useSelector } from '#redux';

import { accountTypeOf } from './accountTypes';
import type { AccountType } from './accountTypes';

/**
 * A category's usual accounts: where it is paid from (Groceries: LCL), or
 * where its money is kept (Emergency moat: LEP savings; Investing: Trade
 * Republic and Bamboo). Only a hint: any account can still be used. Kept as
 * a synced pref holding a JSON list of account ids.
 */
export const CATEGORY_ACCOUNTS_PREF = 'guapwise-category-accounts-';

type Prefs = Record<string, string | undefined>;

export function readAccountIds(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? [
          ...new Set(
            parsed.filter((id): id is string => typeof id === 'string'),
          ),
        ]
      : [];
  } catch {
    return [];
  }
}

/** An empty list is saved as '' so the pref reads as unset. */
export function serializeAccountIds(ids: readonly string[]): string {
  const unique = [...new Set(ids)];
  return unique.length > 0 ? JSON.stringify(unique) : '';
}

/**
 * Accounts that keep a category's money rather than pay its bills: savings,
 * and off-budget assets such as investments. For these the category shows
 * how much is in them next to what it has set aside.
 */
export function isKeepType(type: AccountType) {
  return type === 'savings' || type === 'asset';
}

export type KeptSummary = {
  /** Money the category has set aside for these accounts. */
  setAside: number;
  /** What the accounts hold now. */
  held: number;
  /** Still to move into them (positive), or how much more they hold. */
  gap: number;
};

/**
 * What a category has moved into its off-budget accounts, less what left
 * them again to repay a loan it was saved for. An account can repay more
 * than the category ever put in; that part was not the category's.
 */
export function movedAndStillThere(
  moved: ReadonlyArray<{ date: string; amount: number }>,
  repaid: ReadonlyArray<{ date: string; amount: number }>,
): number {
  let left = 0;
  let next = 0;
  const byDate = (a: { date: string }, b: { date: string }) =>
    a.date.localeCompare(b.date);
  const repayments = [...repaid].sort(byDate);
  const repayUntil = (date: string | null) => {
    while (
      next < repayments.length &&
      (date == null || repayments[next].date < date)
    ) {
      left -= Math.min(repayments[next].amount, Math.max(0, left));
      next += 1;
    }
  };
  for (const { date, amount } of [...moved].sort(byDate)) {
    repayUntil(date);
    left += amount;
  }
  repayUntil(null);
  return left;
}

/**
 * Set aside = what is still available in the category, plus what it has
 * already moved into its off-budget accounts (moving money to an
 * investment account spends it from the category, but it is still yours).
 */
export function keptSummary({
  available,
  moved,
  balances,
}: {
  available: number;
  moved: number;
  balances: number[];
}): KeptSummary {
  const setAside = available + moved;
  const held = balances.reduce((sum, balance) => sum + balance, 0);
  return { setAside, held, gap: setAside - held };
}

/**
 * The account a new transaction in this category is usually paid from: its
 * first usual account that is open and in the budget.
 */
export function usualAccountFor(
  categoryId: string,
  prefs: Prefs,
  accounts: readonly Pick<AccountEntity, 'id' | 'closed' | 'offbudget'>[],
): string | null {
  const ids = readAccountIds(prefs[`${CATEGORY_ACCOUNTS_PREF}${categoryId}`]);
  for (const id of ids) {
    const account = accounts.find(each => each.id === id);
    if (account && !account.closed && !account.offbudget) return account.id;
  }
  return null;
}

/**
 * The category a new transaction from this account usually goes to, when
 * only one category names it (many name a current account, so it would be
 * a guess).
 */
export function onlyCategoryFor(
  accountId: string,
  prefs: Prefs,
  isOpenCategory: (id: string) => boolean = () => true,
): string | null {
  const found = Object.entries(prefs)
    .filter(
      ([key, value]) =>
        key.startsWith(CATEGORY_ACCOUNTS_PREF) &&
        readAccountIds(value).includes(accountId),
    )
    .map(([key]) => key.slice(CATEGORY_ACCOUNTS_PREF.length))
    .filter(isOpenCategory);
  return found.length === 1 ? found[0] : null;
}

/** A category's usual accounts that are still open, in the saved order. */
export function useCategoryAccounts(categoryId: string): AccountEntity[] {
  const saved = useSelector(
    state => state.prefs.synced[`${CATEGORY_ACCOUNTS_PREF}${categoryId}`],
  );
  const { data: accounts = [] } = useAccounts();
  return readAccountIds(saved)
    .map(id => accounts.find(account => account.id === id))
    .filter(
      (account): account is AccountEntity => !!account && !account.closed,
    );
}

/** Sets the usual accounts of one or more categories (a whole group). */
export function useSaveCategoryAccounts() {
  const dispatch = useDispatch();
  return async (categoryIds: readonly string[], accountIds: string[]) => {
    await dispatch(
      saveSyncedPrefs({
        prefs: Object.fromEntries(
          categoryIds.map(id => [
            `${CATEGORY_ACCOUNTS_PREF}${id}`,
            serializeAccountIds(accountIds),
          ]),
        ),
      }),
    );
  };
}

/** Each account's GuapWise type, from its saved type or its balance. */
export function useAccountTypes(
  accounts: readonly AccountEntity[],
  balances: Record<string, number | null>,
): Map<string, AccountType> {
  const synced = useSelector(state => state.prefs.synced);
  return new Map(
    accounts.map(account => [
      account.id,
      accountTypeOf(
        account,
        synced[`guapwise-account-type-${account.id}`],
        balances[account.id] ?? 0,
      ),
    ]),
  );
}
