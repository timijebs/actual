import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import { OverlayArrow } from 'react-aria-components';

import { Popover } from '@actual-app/components/popover';
import { css } from '@emotion/css';

import { gw, scrollAreaClass } from './tokens';

type GwPopoverProps = Omit<
  ComponentProps<typeof Popover>,
  'children' | 'style'
> & {
  width?: number;
  /** Long content scrolls inside the pop-up, below this height. */
  maxHeight?: number;
  /** Extra styles for the pop-up's inner box. */
  style?: CSSProperties;
  children: ReactNode;
};

const arrowClass = css({
  // The nub sits over the pop-up's border, so the two read as one shape.
  '& svg': { display: 'block', marginTop: -1 },
  '&[data-placement="bottom"] svg': {
    transform: 'rotate(180deg)',
    marginTop: 1,
  },
  '&[data-placement="left"] svg': { transform: 'rotate(-90deg)' },
  '&[data-placement="right"] svg': { transform: 'rotate(90deg)' },
});

/**
 * A GuapWise pop-up. Like YNAB's, it points at what opened it, here with a
 * small rounded nub instead of a sharp triangle.
 */
export function GwPopover({
  width,
  maxHeight,
  style,
  children,
  offset = 12,
  ...props
}: GwPopoverProps) {
  return (
    <Popover
      offset={offset}
      {...props}
      style={{
        padding: 0,
        width,
        background: gw.surface,
        border: `1px solid ${gw.line}`,
        borderRadius: 14,
        color: gw.text,
        boxShadow: gw.shadow,
        // The nub sits outside the box, so the box itself mustn't clip.
        overflow: 'visible',
      }}
    >
      <OverlayArrow className={arrowClass}>
        <svg width="22" height="11" viewBox="0 0 22 11" aria-hidden="true">
          <path d="M0 0C5 0 7.5 9.5 11 9.5S17 0 22 0Z" fill={gw.surface} />
          <path
            d="M0 0C5 0 7.5 9.5 11 9.5S17 0 22 0"
            fill="none"
            stroke={gw.line}
            strokeWidth="1"
          />
        </svg>
      </OverlayArrow>
      <div
        className={maxHeight ? scrollAreaClass : undefined}
        style={{
          boxSizing: 'border-box',
          padding: 14,
          maxHeight,
          overflowY: maxHeight ? 'auto' : undefined,
          ...style,
        }}
      >
        {children}
      </div>
    </Popover>
  );
}
