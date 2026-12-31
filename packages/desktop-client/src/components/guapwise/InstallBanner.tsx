import { Trans, useTranslation } from 'react-i18next';

import { css } from '@emotion/css';
import { useLocalStorage } from 'usehooks-ts';

import { useNavigate } from '#hooks/useNavigate';

import { useIsFirstMonthBusy } from './guides/FirstMonthCard';
import { promptInstall } from './installPrompt';
import { gw } from './tokens';
import { useInstall } from './useInstall';

const button = css({
  border: 'none',
  borderRadius: 6,
  padding: '5px 12px',
  '@media (pointer: coarse)': { minHeight: 36 },
  fontFamily: 'inherit',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
});

/**
 * A slim offer on the Budget to put GuapWise on this device. It goes away
 * for good once the app is installed or the user says not now (kept on this
 * device only, not in the budget).
 */
export function InstallBanner({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { installed, canPrompt } = useInstall();
  const isFirstMonthBusy = useIsFirstMonthBusy();
  const [hidden, setHidden] = useLocalStorage<boolean>(
    'guapwise-install-offer-hidden',
    false,
  );

  // One thing at a time: the guided first month goes first
  if (installed || hidden || isFirstMonthBusy) {
    return null;
  }

  async function onInstall() {
    // One tap when the browser allows it, otherwise the steps for this device.
    if (canPrompt) {
      await promptInstall();
      return;
    }
    void navigate('/settings/install');
  }

  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        flexShrink: 0,
        padding: compact ? '14px 16px' : '8px 14px',
        margin: 0,
        // On a phone, a soft card like the ones around it
        borderRadius: compact ? 22 : 8,
        border: compact ? 0 : `1px solid ${gw.line}`,
        background: gw.surface,
        color: gw.text,
        fontSize: 13.5,
        flexWrap: compact ? 'wrap' : 'nowrap',
      }}
    >
      <span style={{ flex: compact ? '1 1 100%' : 1, minWidth: 0 }}>
        {t(
          'Put GuapWise on this device: its own icon, its own window, faster to open.',
        )}
      </span>
      <button
        type="button"
        className={button}
        style={{ background: gw.gold, color: gw.onGold }}
        onClick={onInstall}
      >
        {canPrompt ? <Trans>Install</Trans> : <Trans>Show me how</Trans>}
      </button>
      <button
        type="button"
        className={button}
        style={{ background: 'transparent', color: gw.muted }}
        onClick={() => setHidden(true)}
      >
        <Trans>Not now</Trans>
      </button>
    </div>
  );
}
