import { useEffect, useRef, useState } from 'react';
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

/** The room kept between a pop-up and the edge of the window. */
const EDGE = 12;

/**
 * What a pop-up holds. In a low window there may be too little room beside
 * the thing that opened it; `onShort` then hears by how many pixels, and 0
 * once the pop-up is gone.
 */
function PopoverBody({
  maxHeight,
  style,
  children,
  onShort,
}: Pick<GwPopoverProps, 'maxHeight' | 'style' | 'children'> & {
  onShort: (pixels: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const body = ref.current;
    if (!body) return;
    const observer = new ResizeObserver(() => {
      const box = body.closest('[data-popover]');
      const wanted = Math.min(body.scrollHeight, maxHeight ?? Infinity);
      const short = wanted - body.clientHeight;
      if (!box || short <= 1) return;
      const { top, bottom } = box.getBoundingClientRect();
      const free = box.getAttribute('data-placement')?.startsWith('top')
        ? window.innerHeight - bottom
        : top;
      if (free > EDGE) onShort(Math.min(short, free - EDGE));
    });
    observer.observe(body);
    return () => {
      observer.disconnect();
      onShort(0);
    };
  }, [maxHeight, onShort]);

  return (
    <div
      ref={ref}
      className={scrollAreaClass}
      style={{
        boxSizing: 'border-box',
        padding: 14,
        maxHeight,
        minHeight: 0,
        overflowY: 'auto',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/**
 * A GuapWise pop-up. It points at what opened it with a small triangle, or
 * slides over it when the window is too low to show it whole.
 */
export function GwPopover({
  width,
  maxHeight,
  style,
  children,
  offset = 10,
  ...props
}: GwPopoverProps) {
  const [lift, setLift] = useState(0);

  return (
    <Popover
      offset={offset - lift}
      {...props}
      style={{
        padding: 0,
        width,
        background: gw.surface,
        border: `1px solid ${gw.line}`,
        borderRadius: 14,
        color: gw.text,
        boxShadow: gw.shadow,
        // The nub sits outside the box, so the box itself mustn't clip. In a
        // low window the box gets a height limit, and what's in it scrolls.
        overflow: 'visible',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <OverlayArrow
        className={arrowClass}
        style={{ visibility: lift > 0 ? 'hidden' : undefined }}
      >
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
      <PopoverBody
        maxHeight={maxHeight}
        style={style}
        onShort={pixels => setLift(now => (pixels > 0 ? now + pixels : 0))}
      >
        {children}
      </PopoverBody>
    </Popover>
  );
}
