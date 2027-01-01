import { useTranslation } from 'react-i18next';

import { CurrencyForm } from '#components/guapwise/AccountCurrency';
import { useAccount } from '#hooks/useAccount';

import { PhoneSheet } from './PhoneSheet';

/** The currency an account holds, from the account's menu. */
export function CurrencySheet({ accountId }: { accountId: string }) {
  const { t } = useTranslation();
  const account = useAccount(accountId);
  if (!account) return null;
  return (
    <PhoneSheet
      name="guapwise-phone-currency"
      title={t('Currency of {{name}}', { name: account.name })}
    >
      {({ close }) => (
        <CurrencyForm
          account={account}
          hasTitle={false}
          onOpenChange={isOpen => !isOpen && close()}
        />
      )}
    </PhoneSheet>
  );
}
