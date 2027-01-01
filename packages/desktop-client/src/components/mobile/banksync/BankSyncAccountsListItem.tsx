import { useTranslation } from 'react-i18next';

import { tsToRelativeTime } from '@actual-app/core/shared/util';
import type { AccountEntity } from '@actual-app/core/types/models';

import { BankLogo, useBankLogo } from '#components/guapwise/BankLogo';
import { LinkRow } from '#components/guapwise/phone/ui';
import { gw } from '#components/guapwise/tokens';
import { useLocale } from '#hooks/useLocale';

type BankSyncAccountsListItemProps = {
  account: AccountEntity;
  onAction: (account: AccountEntity, action: 'link' | 'edit') => void;
  isLinked: boolean;
};

export function BankSyncAccountsListItem({
  account,
  onAction,
  isLinked,
}: BankSyncAccountsListItemProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const logo = useBankLogo(account);
  const lastSync = isLinked
    ? tsToRelativeTime(account.last_sync, locale, { capitalize: true })
    : null;

  return (
    <LinkRow
      data-testid="bank-sync-account"
      icon="accounts"
      iconColour={isLinked ? gw.green : gw.muted}
      title={account.name}
      note={
        isLinked ? (
          <span data-vrt-mask>
            {[
              account.bankName ?? t('Unknown'),
              lastSync && t('Last sync: {{time}}', { time: lastSync }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        ) : (
          t('Not linked to a bank')
        )
      }
      tile={logo && <BankLogo account={account} size={42} radius={14} />}
      end={
        <span style={{ color: gw.gold, fontSize: 14, fontWeight: 600 }}>
          {isLinked ? t('Edit') : t('Link account')}
        </span>
      }
      hasArrow={false}
      onClick={() => onAction(account, isLinked ? 'edit' : 'link')}
    />
  );
}
