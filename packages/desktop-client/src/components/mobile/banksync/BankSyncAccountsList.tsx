import { Fragment } from 'react';
import { Trans } from 'react-i18next';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { AccountEntity } from '@actual-app/core/types/models';

import { getGroupedBankSyncEntries } from '#components/banksync/bankSyncUtils';
import type {
  GroupedBankSyncAccounts,
  SyncProviders,
} from '#components/banksync/bankSyncUtils';
import { PhoneCard, SectionLabel } from '#components/guapwise/phone/ui';
import { MOBILE_NAV_SPACE } from '#components/mobile/MobileNavTabs';

import { BankSyncAccountsListItem } from './BankSyncAccountsListItem';

type BankSyncAccountsListProps = {
  groupedAccounts: GroupedBankSyncAccounts;
  syncSourceReadable: Record<SyncProviders, string>;
  onAction: (account: AccountEntity, action: 'link' | 'edit') => void;
};

export function BankSyncAccountsList({
  groupedAccounts,
  syncSourceReadable,
  onAction,
}: BankSyncAccountsListProps) {
  const groupedAccountEntries = getGroupedBankSyncEntries(groupedAccounts);
  const allAccounts = groupedAccountEntries.flatMap(([, accounts]) => accounts);

  if (allAccounts.length === 0) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 20,
        }}
      >
        <Text
          style={{
            fontSize: 16,
            color: theme.pageTextSubdued,
            textAlign: 'center',
          }}
        >
          <Trans>No accounts found matching your search.</Trans>
        </Text>
      </View>
    );
  }

  const shouldShowProviderHeaders = groupedAccountEntries.length > 1;

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        overflow: 'auto',
        padding: `0 16px ${MOBILE_NAV_SPACE}`,
      }}
    >
      {groupedAccountEntries.map(([provider, accounts]) => (
        <Fragment key={provider}>
          {shouldShowProviderHeaders && (
            <SectionLabel>{syncSourceReadable[provider]}</SectionLabel>
          )}
          <PhoneCard>
            {accounts.map(account => (
              <BankSyncAccountsListItem
                key={account.id}
                account={account}
                onAction={onAction}
                isLinked={!!account.account_sync_source}
              />
            ))}
          </PhoneCard>
        </Fragment>
      ))}
    </div>
  );
}
