import { useTranslation } from 'react-i18next';

import type { AccountEntity } from '@actual-app/core/types/models';

/**
 * GuapWise's account types. Budget accounts hold money you plan with; loans
 * and tracking accounts are followed but kept out of the budget.
 */
export const ACCOUNT_TYPES = {
  budget: ['checking', 'savings', 'cash', 'credit-card', 'line-of-credit'],
  loan: [
    'mortgage',
    'car-loan',
    'student-loan',
    'personal-loan',
    'medical-debt',
    'other-debt',
    // Pay in 3/4: what's left to pay is a debt, outside the budget.
    'pay-later',
  ],
  tracking: ['asset', 'liability'],
} as const;

export type AccountFamily = keyof typeof ACCOUNT_TYPES;
export const ACCOUNT_FAMILIES: AccountFamily[] = ['budget', 'loan', 'tracking'];
export type AccountType = (typeof ACCOUNT_TYPES)[AccountFamily][number];

const ALL_TYPES: readonly string[] = Object.values(ACCOUNT_TYPES).flat();

export function isAccountType(value: unknown): value is AccountType {
  return typeof value === 'string' && ALL_TYPES.includes(value);
}

export function familyOf(type: AccountType): AccountFamily {
  if ((ACCOUNT_TYPES.loan as readonly string[]).includes(type)) return 'loan';
  if ((ACCOUNT_TYPES.tracking as readonly string[]).includes(type)) {
    return 'tracking';
  }
  return 'budget';
}

export function isOffBudgetType(type: AccountType) {
  return familyOf(type) !== 'budget';
}

/**
 * Accounts made before GuapWise knew their type get a sensible one: budget
 * accounts are checking, others an asset or a liability by their balance.
 */
export function accountTypeOf(
  account: Pick<AccountEntity, 'offbudget'>,
  saved: string | undefined,
  balance: number,
): AccountType {
  if (isAccountType(saved)) return saved;
  if (!account.offbudget) return 'checking';
  return balance < 0 ? 'liability' : 'asset';
}

/**
 * Types an account can switch to. Moving between budget and off-budget
 * would change how its past transactions count in the budget, so it stays
 * on its side; within a side, any type goes (YNAB allows no switch at all).
 */
export function switchableTypes(type: AccountType): AccountType[] {
  return isOffBudgetType(type)
    ? [...ACCOUNT_TYPES.loan, ...ACCOUNT_TYPES.tracking]
    : [...ACCOUNT_TYPES.budget];
}

export function useAccountTypeLabels() {
  const { t } = useTranslation();
  const types: Record<AccountType, string> = {
    checking: t('Current account'),
    savings: t('Savings'),
    cash: t('Cash'),
    'credit-card': t('Credit card'),
    'line-of-credit': t('Overdraft or credit line'),
    'pay-later': t('Pay later (Pay in 3 or 4)'),
    mortgage: t('Mortgage'),
    'car-loan': t('Car loan'),
    'student-loan': t('Student loan'),
    'personal-loan': t('Personal loan'),
    'medical-debt': t('Medical debt'),
    'other-debt': t('Other debt'),
    asset: t('Asset (investments, property)'),
    liability: t('Liability (money owed)'),
  };
  const families: Record<AccountFamily, string> = {
    budget: t('Budget accounts'),
    loan: t('Loans'),
    tracking: t('Tracking'),
  };
  return { types, families };
}
