import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import type { AccountEntity } from '@actual-app/core/types/models';

import { useSyncServerStatus } from '#hooks/useSyncServerStatus';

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

  if (status.kind === 'none') {
    return null;
  }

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
