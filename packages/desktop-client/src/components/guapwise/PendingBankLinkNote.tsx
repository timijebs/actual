import { Trans, useTranslation } from 'react-i18next';

import { css } from '@emotion/css';

import { useLocalPref } from '#hooks/useLocalPref';
import { useSyncServerStatus } from '#hooks/useSyncServerStatus';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch, useSelector } from '#redux';

import { PENDING_LINK_MS } from './BankLinkModal';
import { gw } from './tokens';
import { useNow } from './useNow';

const button = css({
  border: 'none',
  borderRadius: 6,
  padding: '5px 12px',
  fontFamily: 'inherit',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
});

/**
 * A bank link closed half-way: a small note to pick it up where it was
 * left, while the bank's approval can still be used.
 */
export function PendingBankLinkNote() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const [pending, , clearPending] = useLocalPref('guapwise.pendingBankLink');
  const isLinking = useSelector(state =>
    state.modals.modalStack.some(modal => modal.name === 'guapwise-bank-link'),
  );
  const serverStatus = useSyncServerStatus();
  const now = useNow(30 * 1000);

  if (
    !pending ||
    isLinking ||
    serverStatus !== 'online' ||
    now.getTime() - pending.startedAt > PENDING_LINK_MS
  ) {
    return null;
  }

  return (
    <div
      role="status"
      style={{
        position: 'fixed',
        right: 20,
        bottom: 20,
        zIndex: 400,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '10px 14px',
        borderRadius: 10,
        border: `1px solid ${gw.gold}`,
        background: gw.surface,
        color: gw.text,
        fontSize: 13.5,
        boxShadow: gw.shadow,
      }}
    >
      <span>{t('Finish linking {{bank}}', { bank: pending.bank.name })}</span>
      <button
        type="button"
        className={button}
        style={{ background: gw.gold, color: gw.onGold }}
        onClick={() =>
          dispatch(
            pushModal({
              modal: {
                name: 'guapwise-bank-link',
                options: {
                  upgradingAccountId: pending.upgradingAccountId ?? undefined,
                  resume: pending,
                },
              },
            }),
          )
        }
      >
        <Trans>Finish</Trans>
      </button>
      <button
        type="button"
        className={button}
        style={{ background: 'transparent', color: gw.muted }}
        onClick={() => clearPending()}
      >
        <Trans>Not now</Trans>
      </button>
    </div>
  );
}
