import { Trans, useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { css } from '@emotion/css';

import { useLocalPref } from '#hooks/useLocalPref';
import { useSyncServerStatus } from '#hooks/useSyncServerStatus';

import { gw } from './tokens';
import { useBankAlerts, useBankText, useReconnectBank } from './useBankStatus';
import { useNow } from './useNow';

const DAY_MS = 24 * 60 * 60 * 1000;

const button = css({
  border: 'none',
  borderRadius: 6,
  padding: '5px 12px',
  fontFamily: 'inherit',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  '&:disabled': { opacity: 0.5, cursor: 'default' },
});

/**
 * A slim note on the Budget, only when a bank link runs out within two
 * weeks or has stopped. It can be hidden for a day, and comes back after.
 */
export function BankLinkBanner() {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const alerts = useBankAlerts();
  const bankText = useBankText();
  const reconnect = useReconnectBank();
  const serverStatus = useSyncServerStatus();
  const [hiddenUntil, setHiddenUntil] = useLocalPref(
    'guapwise.bankBannerHiddenUntil',
  );
  const now = useNow();

  const first = alerts[0];
  if (!first || (hiddenUntil != null && hiddenUntil > now.getTime())) {
    return null;
  }

  const isStopped = first.kind === 'stopped';
  const accent = isStopped ? gw.red : gw.gold;
  const more = alerts.length - 1;

  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        flexShrink: 0,
        padding: isNarrowWidth ? '12px 16px' : '8px 14px',
        borderRadius: isNarrowWidth ? 22 : 8,
        flexWrap: isNarrowWidth ? 'wrap' : undefined,
        border: `1px solid ${accent}`,
        background: gw.surface,
        color: gw.text,
        fontSize: 13.5,
      }}
    >
      <span
        aria-hidden
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          background: accent,
          flexShrink: 0,
        }}
      />
      <span style={{ flex: isNarrowWidth ? '1 1 80%' : 1, minWidth: 0 }}>
        {isStopped
          ? t('{{bank}} stopped syncing. Reconnect to get new transactions.', {
              bank: first.bank,
            })
          : t(
              '{{bank}} needs a quick reconnect {{when}} so new transactions keep arriving.',
              { bank: first.bank, when: bankText.inDays(first.daysLeft) },
            )}
        {more > 0 && (
          <span style={{ color: gw.muted }}>
            {' '}
            {t('(and {{count}} more)', { count: more })}
          </span>
        )}
      </span>
      <button
        type="button"
        className={button}
        style={{ background: accent, color: isStopped ? gw.onRed : gw.onGold }}
        disabled={serverStatus !== 'online'}
        onClick={() => reconnect(first.accountIds[0])}
      >
        <Trans>Reconnect</Trans>
      </button>
      <button
        type="button"
        className={button}
        style={{ background: 'transparent', color: gw.muted }}
        onClick={() => setHiddenUntil(now.getTime() + DAY_MS)}
      >
        <Trans>Hide for a day</Trans>
      </button>
    </div>
  );
}
