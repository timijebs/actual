import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import type { AccountEntity } from '@actual-app/core/types/models';

import { FinancialText } from '#components/FinancialText';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { useSheetValue } from '#hooks/useSheetValue';
import { useSyncServerStatus } from '#hooks/useSyncServerStatus';
import { accountBalance } from '#spreadsheet/bindings';

import { needsReconnect } from './bankStatus';
import { gw } from './tokens';
import {
  useBankAccountStatus,
  useBankText,
  useReconnectBank,
} from './useBankStatus';

/**
 * Beside the account's sync button: when it last synced, and a Reconnect
 * button once its bank link runs out soon or has stopped.
 */
export function AccountBankStatus({ account }: { account: AccountEntity }) {
  const { t } = useTranslation();
  const bankText = useBankText();
  const reconnect = useReconnectBank();
  const serverStatus = useSyncServerStatus();
  const { status, link } = useBankAccountStatus(account);
  const format = useFormat();
  const balance =
    useSheetValue<'account', 'balance'>(accountBalance(account.id)) ?? 0;

  if (status.kind === 'none') {
    return null;
  }

  // What the bank said the balance was at the last sync, so a gap between
  // the bank and GuapWise shows straight away.
  const bankBalance = account.balance_current;
  const gap = bankBalance == null ? 0 : balance - bankBalance;

  const isStopped = status.kind === 'stopped';
  const accent = isStopped ? gw.red : gw.gold;

  return (
    <>
      <Text
        style={{ fontSize: 13, color: gw.muted }}
        title={bankText.tooltip(account, status, link)}
      >
        {bankText.syncedAt(account.last_sync)}
      </Text>
      {bankBalance != null && (
        <Text
          style={{
            fontSize: 13,
            color: Math.abs(gap) >= 1 ? gw.gold : gw.muted,
          }}
          title={
            Math.abs(gap) >= 1
              ? t(
                  'Your bank said {{bank}} at the last sync; GuapWise has {{gap}} more. A payment entered by hand twice, a pending payment, or a transfer added on both sides can cause this. Some banks count an overdraft allowance in.',
                  {
                    bank: format(bankBalance, 'financial'),
                    gap: format(gap, 'financial'),
                  },
                )
              : t('Your bank said the same at the last sync.')
          }
        >
          <Trans>Bank:</Trans>{' '}
          <PrivacyFilter>
            <FinancialText>{format(bankBalance, 'financial')}</FinancialText>
          </PrivacyFilter>
        </Text>
      )}
      {needsReconnect(status) && (
        <Button
          aria-label={t('Reconnect')}
          isDisabled={serverStatus !== 'online'}
          onPress={() => reconnect(account.id)}
          style={{
            color: accent,
            borderColor: accent,
            backgroundColor: 'transparent',
          }}
        >
          <Trans>Reconnect</Trans>
        </Button>
      )}
    </>
  );
}
