import type { ComponentProps, CSSProperties } from 'react';

import { css, cx } from '@emotion/css';

import { Money } from './phone/ui';
import { gw } from './tokens';

/**
 * How the Unassigned card looks, on the laptop and on the phone: one place,
 * so that both always say the same.
 */

/** Red for too much given out, green for money to give, else plain. */
export function unassignedColours(unassigned: number) {
  const look =
    unassigned < 0
      ? { light: gw.overLight, base: gw.overBg, glow: gw.overGlow }
      : unassigned > 0
        ? { light: gw.readyLight, base: gw.readyBg, glow: gw.readyGlow }
        : null;
  return {
    words: look ? gw.white : gw.muted,
    amount: look ? gw.white : gw.text,
    line: gw.edgeLight,
    card: {
      background: look
        ? `radial-gradient(130% 150% at 0% 0%, ${look.light}, ${look.base} 62%)`
        : gw.surface,
      boxShadow: look
        ? `inset 0 1px 0 ${gw.edgeLight}, 0 10px 28px -10px ${look.glow}`
        : 'none',
      color: look ? gw.white : gw.text,
    } satisfies CSSProperties,
  };
}

/** The gold button on the card: raised, and it gives when pressed. */
export function HeroButton({ className, ...props }: ComponentProps<'button'>) {
  return (
    <button type="button" {...props} className={cx(heroClass, className)} />
  );
}

const raised = `inset 0 1px 0 ${gw.edgeLightStrong}, 0 1px 2px ${gw.liftShadow}`;

const heroClass = css({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 7,
  flexShrink: 0,
  height: 46,
  margin: 0,
  padding: '0 18px',
  border: 0,
  borderRadius: 999,
  background: gw.goldLit,
  boxShadow: `${raised}, 0 6px 16px -4px ${gw.liftShadow}`,
  color: gw.onGold,
  font: 'inherit',
  fontSize: 15,
  fontWeight: 700,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  WebkitTapHighlightColor: 'transparent',
  touchAction: 'manipulation',
  transition: 'transform 140ms ease, box-shadow 140ms ease',
  '@media (hover: hover)': {
    '&:hover': {
      background: gw.goldLitHover,
      transform: 'translateY(-1px)',
      boxShadow: `${raised}, 0 10px 20px -4px ${gw.liftShadow}`,
    },
  },
  '&:active': {
    transform: 'scale(0.96)',
    boxShadow: `${raised}, 0 2px 6px -2px ${gw.liftShadow}`,
  },
});

/** The month's totals, in a sunken tray of their own under the big number. */
export function TotalsTray({
  totals,
  columns,
  colours,
}: {
  totals: Array<{ label: string; amount: string }>;
  columns: 2 | 3;
  colours: ReturnType<typeof unassignedColours>;
}) {
  return (
    <dl
      style={{
        display: 'grid',
        gridTemplateColumns: columns === 2 ? '1fr 1fr' : 'repeat(3, auto)',
        justifyContent: columns === 3 ? 'space-between' : undefined,
        gap: '10px 14px',
        margin: '18px 0 0',
        padding: '12px 14px',
        borderRadius: 16,
        background: gw.sunken,
      }}
    >
      {totals.map(({ label, amount }) => (
        <div key={label} style={{ minWidth: 0 }}>
          <dt style={{ fontSize: 12.5, color: colours.words, opacity: 0.85 }}>
            {label}
          </dt>
          <dd style={{ margin: '2px 0 0' }}>
            {/* All in one size, small enough for the longest */}
            <Money
              size={
                columns === 3 && totals.some(each => each.amount.length > 10)
                  ? 13.5
                  : 15
              }
              colour={colours.amount}
            >
              {amount}
            </Money>
          </dd>
        </div>
      ))}
    </dl>
  );
}
