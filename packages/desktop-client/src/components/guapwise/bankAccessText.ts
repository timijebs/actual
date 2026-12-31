import type { BankAccessEvent } from '@actual-app/core/types/server-events';
import i18next, { t } from 'i18next';

/** Says what became of the permission at the bank after unlinking. */
export function bankAccessText({
  result,
  bank,
  validUntil,
}: BankAccessEvent): string {
  const name = bank ?? t('your bank');
  if (result === 'ended') {
    return t('Unlinked. Your permission at {{bank}} has ended too.', {
      bank: name,
    });
  }
  if (result === 'in-use') {
    return t(
      'Unlinked. Your permission at {{bank}} stays, because another linked account uses it.',
      { bank: name },
    );
  }
  if (validUntil && Date.parse(validUntil) <= Date.now()) {
    return t('Unlinked. Your permission at {{bank}} had already run out.', {
      bank: name,
    });
  }
  return validUntil
    ? t(
        'Unlinked. Your permission at {{bank}} could not be ended from here. It runs out by itself on {{date}}.',
        {
          bank: name,
          date: new Date(validUntil).toLocaleDateString(i18next.language, {
            day: 'numeric',
            month: 'long',
          }),
        },
      )
    : t(
        'Unlinked. Your permission at {{bank}} could not be ended from here. It runs out by itself.',
        { bank: name },
      );
}
