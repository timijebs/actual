import type { AccountEntity } from '@actual-app/core/types/models';
import { t } from 'i18next';

export function validateAccountName(
  newAccountName: string,
  accountId: string,
  accounts: AccountEntity[],
): string {
  newAccountName = newAccountName.trim();
  if (newAccountName.length) {
    const duplicateNamedAccounts = accounts.filter(
      account => account.name === newAccountName && account.id !== accountId,
    );
    if (duplicateNamedAccounts.length) {
      return t('You already have an account called {{name}}.', {
        name: newAccountName,
      });
    } else {
      return '';
    }
  } else {
    return t('Give the account a name.');
  }
}
