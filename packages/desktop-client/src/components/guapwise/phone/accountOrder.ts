import type { AccountEntity } from '@actual-app/core/types/models';

export const isOpenBudget = (account: AccountEntity) =>
  !account.offbudget && !account.closed;
export const isOpenOther = (account: AccountEntity) =>
  !!account.offbudget && !account.closed;

/** The open accounts, from top to bottom as the Accounts screen lists them. */
export function accountsInOrder(accounts: AccountEntity[]): AccountEntity[] {
  return [...accounts.filter(isOpenBudget), ...accounts.filter(isOpenOther)];
}

/**
 * The account one step on or back, and round again at the ends. From a screen
 * that is not in the row, such as All accounts, a step lands on the first or
 * the last one. Null when there is nowhere else to go.
 */
export function neighbour(
  ids: string[],
  current: string | undefined,
  step: 1 | -1,
): string | null {
  const at = current ? ids.indexOf(current) : -1;
  const next =
    at === -1
      ? step === 1
        ? 0
        : ids.length - 1
      : (at + step + ids.length) % ids.length;
  return ids[next] && ids[next] !== current ? ids[next] : null;
}
