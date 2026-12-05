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
 * A GuapWise pop-up. It points at what opened it with a small triangle.
 */
export function GwPopover({
  width,
  maxHeight,
  style,
  children,
  offset = 10,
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
        <svg width="18" height="9" viewBox="0 0 18 9" aria-hidden="true">
          <path d="M0 0L9 9L18 0Z" fill={gw.surface} />
          <path
            d="M0 0L9 9L18 0"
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
