import { Trans } from 'react-i18next';

import { css } from '@emotion/css';

import { closeBudget } from '#budgetfiles/budgetfilesSlice';
import { useDispatch } from '#redux';

import { useIsDemo } from './demo';
import { gw } from './tokens';

const button = css({
  border: 'none',
  borderRadius: 6,
  padding: '5px 12px',
  '@media (pointer: coarse)': { minHeight: 36 },
  fontFamily: 'inherit',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  background: gw.gold,
  color: gw.onGold,
});

/** Above the demo's budget: it is only a demo, and the way out of it. */
export function DemoNote({ compact = false }: { compact?: boolean }) {
  const dispatch = useDispatch();
  const isDemo = useIsDemo();

  if (!isDemo) return null;

  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        flexShrink: 0,
        padding: compact ? '10px 12px 10px 16px' : '10px 12px 10px 18px',
        borderRadius: compact ? 22 : 16,
        background: gw.surface,
        color: gw.text,
        fontSize: 13.5,
      }}
    >
      <span style={{ flex: 1, minWidth: 0 }}>
        <Trans>A made-up budget. Change anything you like.</Trans>
      </span>
      <button
        type="button"
        className={button}
        onClick={() => void dispatch(closeBudget())}
      >
        <Trans>Start my own</Trans>
      </button>
    </div>
  );
}
