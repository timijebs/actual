import type { ComponentProps } from 'react';

import { css } from '@emotion/css';

import { gw } from '#components/guapwise/tokens';

type GuideButtonProps = Omit<ComponentProps<'button'>, 'type' | 'className'> & {
  kind?: 'gold' | 'plain' | 'quiet';
};

/** The one button shape the guides use. */
export function GuideButton({ kind = 'plain', ...props }: GuideButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={css({
        flexShrink: 0,
        minHeight: 34,
        padding: '0 14px',
        borderRadius: 8,
        border: 0,
        background:
          kind === 'gold'
            ? gw.gold
            : kind === 'plain'
              ? gw.tile
              : 'transparent',
        color:
          kind === 'gold' ? gw.onGold : kind === 'plain' ? gw.text : gw.muted,
        font: 'inherit',
        fontSize: 13.5,
        fontWeight: 600,
        cursor: 'pointer',
        '&:hover': {
          background:
            kind === 'gold'
              ? gw.goldHover
              : kind === 'plain'
                ? gw.tileHover
                : gw.tile,
          color: kind === 'gold' ? gw.onGold : gw.text,
        },
      })}
    />
  );
}
