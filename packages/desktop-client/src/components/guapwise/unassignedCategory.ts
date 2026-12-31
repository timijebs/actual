import type { TFunction } from 'i18next';

type Category = { name: string; is_income?: boolean };

/**
 * The income category money lands in while it has no purpose yet. GuapWise
 * calls it Unassigned; in the budget file it is still named "Income".
 */
export function isUnassignedCategory(category: Category) {
  return (
    !!category.is_income && category.name.trim().toLowerCase() === 'income'
  );
}

/** What a transaction in this category shows, the same as the picker says. */
export function transactionCategoryName(category: Category, t: TFunction) {
  return isUnassignedCategory(category)
    ? t('Inflow: Unassigned')
    : category.name;
}
