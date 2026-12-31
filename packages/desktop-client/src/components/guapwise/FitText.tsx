import { useEffect, useRef } from 'react';
import type { CSSProperties, ElementType, ReactNode } from 'react';

type Fitted = {
  inner: HTMLElement;
  container: HTMLElement;
  min: number;
  max: number;
  /** The room there was when the size was last worked out. */
  width?: number;
};

const waiting = new Set<Fitted>();
const byContainer = new Map<Element, Fitted>();
let frame: number | null = null;

function contentWidth(element: HTMLElement) {
  const { paddingLeft, paddingRight } = getComputedStyle(element);
  return (
    element.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
  );
}

/** The largest size, in tenths of a pixel, at which the text has room. */
export function fittingSize({
  text,
  room,
  min,
  max,
}: {
  /** How wide the text is at `max`. */
  text: number;
  room: number;
  min: number;
  max: number;
}): number {
  if (text <= room || room <= 0) return max;
  return Math.max(min, Math.floor(((max * room) / text) * 10) / 10);
}

/**
 * Changes every text first, then measures them all, then sets the sizes. The
 * browser lays the page out once that way, not once or more per amount.
 */
function fitAll() {
  frame = null;
  const all = [...waiting].filter(({ inner }) => inner.isConnected);
  waiting.clear();
  for (const { inner, container, max } of all) {
    container.style.display = 'flex';
    container.style.alignItems = 'start';
    inner.style.display = 'block';
    inner.style.whiteSpace = 'nowrap';
    inner.style.fontSize = `${max}px`;
  }
  const sizes = all.map(fitted => {
    const room = contentWidth(fitted.container);
    fitted.width = room;
    return fittingSize({ ...fitted, text: fitted.inner.scrollWidth, room });
  });
  all.forEach(({ inner, max }, index) => {
    if (sizes[index] !== max) {
      inner.style.fontSize = `${sizes[index]}px`;
    }
  });
}

function fitSoon(fitted: Fitted) {
  waiting.add(fitted);
  frame ??= requestAnimationFrame(fitAll);
}

let observer: ResizeObserver | null = null;

function onResize(entries: ResizeObserverEntry[]) {
  for (const { target, contentRect } of entries) {
    const fitted = byContainer.get(target);
    if (
      fitted &&
      (fitted.width == null || Math.abs(contentRect.width - fitted.width) >= 1)
    ) {
      fitSoon(fitted);
    }
  }
}

type FitTextProps = {
  as: ElementType;
  minFontSizePx: number;
  maxFontSizePx: number;
  style?: CSSProperties;
  children?: ReactNode;
  [prop: string]: unknown;
};

/**
 * One line of text that gets smaller when it has too little room. The phone's
 * Budget shows over a hundred of these at once, which is why they are measured
 * together (`fitAll`).
 */
export function FitText({
  as: Component,
  minFontSizePx: min,
  maxFontSizePx: max,
  children,
  ...props
}: FitTextProps) {
  const ref = useRef<HTMLElement>(null);
  const fittedRef = useRef<Fitted>(null);

  useEffect(() => {
    const inner = ref.current;
    const container = inner?.parentElement;
    if (!inner || !container) return;

    const fitted: Fitted = { inner, container, min, max };
    fittedRef.current = fitted;
    byContainer.set(container, fitted);
    observer ??= new ResizeObserver(onResize);
    observer.observe(container);
    return () => {
      observer?.unobserve(container);
      byContainer.delete(container);
      waiting.delete(fitted);
      fittedRef.current = null;
    };
  }, [min, max]);

  useEffect(() => {
    if (fittedRef.current) {
      fitSoon(fittedRef.current);
    }
  }, [children, min, max]);

  return (
    <Component ref={ref} {...props}>
      {children}
    </Component>
  );
}
