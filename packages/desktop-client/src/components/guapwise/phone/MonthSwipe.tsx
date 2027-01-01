import { useLayoutEffect, useRef } from 'react';
import type { ReactNode, Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { useSwipeable } from 'react-swipeable';
import type { SwipeEventData } from 'react-swipeable';

import * as monthUtils from '@actual-app/core/shared/months';

import { gw } from '#components/guapwise/tokens';
import { useLocale } from '#hooks/useLocale';

import { monthAfterSwipe } from './monthAfterSwipe';
import { pressable } from './ui';

type Touch = Pick<SwipeEventData, 'event'>;

/** Rows that scroll sideways themselves carry this, and keep their swipes. */
export const ownSwipe = { 'data-own-swipe': true };

/**
 * Swiping the Budget left or right goes to the next or the last month. The
 * page follows the finger, and the new month slides in from the side it came
 * from.
 */
export function useMonthSwipe({
  month,
  start,
  end,
  onChange,
}: {
  /** The month on the screen; null while the first one loads. */
  month: string | null;
  start: string;
  end: string;
  onChange: (month: string) => void;
}) {
  const titleRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef<string | null>(null);
  const isSidewaysRef = useRef(false);

  // Straight on the page: drawing the whole Budget again for every step of a
  // finger would stutter
  const place = (x: number, opacity = 1) => {
    for (const element of [titleRef.current, pageRef.current]) {
      if (!element) continue;
      element.style.transform = x ? `translateX(${x}px)` : '';
      element.style.opacity = opacity === 1 ? '' : String(opacity);
    }
  };

  useLayoutEffect(() => {
    const before = shownRef.current;
    shownRef.current = month;
    if (!month || !before || month === before) return;
    const from = month > before ? 70 : -70;
    for (const element of [titleRef.current, pageRef.current]) {
      if (!element) continue;
      element.style.transform = '';
      element.style.opacity = '';
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        element.animate(
          [
            { opacity: 0, transform: `translateX(${from}px)` },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 200, easing: 'ease-out' },
        );
      }
    }
  }, [month]);

  const target = ({ deltaX, velocity }: SwipeEventData) =>
    month ? monthAfterSwipe({ month, start, end, deltaX, velocity }) : null;

  const hasOwnSwipe = ({ target }: Touch['event']) =>
    target instanceof Element && target.closest('[data-own-swipe]') != null;

  const handlers = {
    // Pulling down to refresh listens around this and takes any finger that
    // drifts down a little: it must not hear of a sideways one
    onTouchStartOrOnMouseDown: ({ event }: Touch) => {
      if (hasOwnSwipe(event)) event.stopPropagation();
    },
    onSwipeStart: ({ dir, event }: SwipeEventData) => {
      isSidewaysRef.current =
        (dir === 'Left' || dir === 'Right') && !hasOwnSwipe(event);
    },
    onSwiping: ({ deltaX, event }: SwipeEventData) => {
      if (!isSidewaysRef.current || !month) return;
      event.stopPropagation();
      const isEnd = deltaX < 0 ? month >= end : month <= start;
      // Nothing further that way: it only gives a little
      place(isEnd ? deltaX / 5 : deltaX * 0.6, isEnd ? 1 : 0.75);
    },
    onSwiped: (data: SwipeEventData) => {
      if (!isSidewaysRef.current) return;
      isSidewaysRef.current = false;
      const next = target(data);
      if (next) {
        // Stays aside until the new month has its numbers
        place(data.deltaX < 0 ? -70 : 70, 0.4);
        onChange(next);
      } else {
        place(0);
      }
    },
  };
  // The browser took the finger over, to scroll up or down
  const onTouchCancel = () => {
    isSidewaysRef.current = false;
    place(0);
  };

  return {
    titleRef,
    pageRef,
    titleSwipe: { ...useSwipeable(handlers), onTouchCancel },
    pageSwipe: { ...useSwipeable(handlers), onTouchCancel },
  };
}

/**
 * The month at the top, between the names of the months beside it: they say
 * that there is more on both sides, and a tap goes there too.
 */
export function MonthStrip({
  month,
  start,
  end,
  onChange,
  ref,
  children,
}: {
  month: string;
  start: string;
  end: string;
  onChange: (month: string) => void;
  ref: Ref<HTMLDivElement>;
  /** The button of the month itself. */
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const beside = (step: 1 | -1, label: string) => {
    const each = monthUtils.addMonths(month, step);
    return (
      <button
        type="button"
        aria-label={label}
        disabled={each < start || each > end}
        onClick={() => onChange(each)}
        className={pressable}
        style={{
          flexShrink: 0,
          textAlign: step === 1 ? 'right' : 'left',
          fontSize: 15,
          fontWeight: 600,
          letterSpacing: 0,
          color: gw.muted,
        }}
      >
        {monthUtils.format(each, 'MMM', locale)}
      </button>
    );
  };

  return (
    <div
      ref={ref}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        minWidth: 0,
        overflow: 'hidden',
      }}
    >
      {beside(-1, t('Previous month'))}
      {children}
      {beside(1, t('Next month'))}
    </div>
  );
}
