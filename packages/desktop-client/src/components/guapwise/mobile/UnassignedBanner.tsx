import { Trans } from 'react-i18next';

import { css } from '@emotion/css';

import { FinancialText } from '#components/FinancialText';
import { gw } from '#components/guapwise/tokens';
import { useUnassigned } from '#components/guapwise/useUnassigned';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

/**
 * The phone Budget's green Unassigned banner, like the desktop's: the money
 * still without a purpose, with Quick fill one tap away. Negative amounts are
 * left to the "assigned too much" banner below it.
 */
export function UnassignedBanner({ month }: { month: string }) {
  const amount = useUnassigned() ?? 0;
  const format = useFormat();
  const dispatch = useDispatch();
  if (amount <= 0) {
    return null;
  }

  return (
    <div
      data-guide="unassigned"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        margin: '10px 0',
        padding: '10px 14px',
        borderRadius: 14,
        background: gw.readyBg,
        color: gw.white,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <FinancialText
          style={{ fontSize: 20, fontWeight: 700, color: gw.white }}
        >
          <PrivacyFilter>{format(amount, 'financial')}</PrivacyFilter>
        </FinancialText>
        <span style={{ fontSize: 13, opacity: 0.9 }}>
          <Trans>Unassigned</Trans>
        </span>
      </div>
      <button
        type="button"
        onClick={() =>
          dispatch(
            pushModal({
              modal: { name: 'guapwise-mobile-quick-fill', options: { month } },
            }),
          )
        }
        className={css({
          minHeight: 40,
          padding: '0 16px',
          borderRadius: 999,
          border: 0,
          background: gw.readyButton,
          color: gw.white,
          font: 'inherit',
          fontSize: 14,
          fontWeight: 600,
          cursor: 'pointer',
        })}
      >
        <Trans>Quick fill</Trans>
      </button>
    </div>
  );
}
