import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { css, cx } from '@emotion/css';

import { gw } from '#components/guapwise/tokens';
import { useLocale } from '#hooks/useLocale';
import { hapticKeyPress } from '#util/haptics';

import { PhoneIcon } from './icons';
import { pressable } from './ui';
import {
  FRAME_WIDTH,
  monthAt,
  placeOnWheel,
  scrollFor,
  sideOfFrame,
} from './wheel';

/** How long the wheel rests on a month before the numbers follow. */
const REST_MS = 110;
/** What Undo, Redo and Help take at the right, there or not. */
const BUTTONS_ROOM = 160;
/** Months drawn on each side of the one in front. */
const DRAWN = 5;

/**
 * The months as a wheel at the top of the Budget. A finger turns it, past as
 * many months as it likes, and the numbers below follow once it rests. Only
 * this row moves.
 */
export function MonthWheel({
  month,
  wanted,
  start,
  end,
  onChange,
  onOpen,
}: {
  /** The month whose numbers are on the screen. */
  month: string;
  /** The month asked for: the numbers can still be on their way. */
  wanted: string;
  /** The first and last month of the budget. */
  start: string;
  end: string;
  onChange: (month: string) => void;
  /** A tap on the month in front. */
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const months = monthUtils.rangeInclusive(start, end);
  const thisYear = monthUtils.currentMonth().slice(0, 4);
  const [front, setFront] = useState(() => months.indexOf(wanted));
  const wheelRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLSpanElement>(null);
  const restRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Where a tap sends the wheel; null while a finger has it. */
  const goalRef = useRef<number | null>(null);
  /** The month the wheel rests on, or was sent to. */
  const homeRef = useRef(0);
  /** Where the wheel was still turning to when a finger came down. */
  const turningRef = useRef<number | null>(null);
  const isTouchedRef = useRef(false);
  /** Whether what moves the wheel is a finger on it, or its last push. */
  const isHandRef = useRef(false);
  /** The month this wheel itself asked for. */
  const askedRef = useRef<string | null>(null);
  const startRef = useRef<string | null>(null);

  // Straight on the page: a wheel has to keep up with the finger
  const draw = () => {
    const wheel = wheelRef.current;
    if (!wheel) return;
    for (const item of wheel.querySelectorAll<HTMLElement>('[data-place]')) {
      const { x, scale, opacity, inFront } = placeOnWheel(
        Number(item.dataset.place),
        wheel.scrollLeft,
      );
      item.style.transform = `translate(-50%, -50%) translateX(${x}px) scale(${scale})`;
      item.style.opacity = String(opacity);
      item.style.setProperty('--in-front', String(inFront));
    }
  };

  const isAt = (place: number) =>
    Math.abs((wheelRef.current?.scrollLeft ?? 0) - scrollFor(place)) < 1.5;

  const turnTo = (place: number, isSmooth: boolean) => {
    const isStill =
      !isSmooth ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    homeRef.current = place;
    // Already there, no scrolling will tell that it arrived
    goalRef.current = isAt(place) ? null : place;
    wheelRef.current?.scrollTo({
      left: scrollFor(place),
      behavior: isStill ? 'instant' : 'smooth',
    });
  };

  const ask = (place: number) => {
    clearTimeout(restRef.current);
    if (months[place] === wanted) return;
    askedRef.current = months[place];
    onChange(months[place]);
  };

  useLayoutEffect(draw);

  // The month was chosen somewhere else, or the budget got earlier months
  useLayoutEffect(() => {
    const isNew = startRef.current !== start;
    startRef.current = start;
    const isOwn = askedRef.current === wanted;
    askedRef.current = null;
    if (isOwn && !isNew) return;
    turnTo(months.indexOf(wanted), !isNew);
  }, [wanted, start, months]);

  useEffect(() => () => clearTimeout(restRef.current), []);

  const onScroll = () => {
    const wheel = wheelRef.current;
    if (!wheel) return;
    if (goalRef.current === null && !isHandRef.current) {
      // Chrome can finish a swipe that a tap cut short long after, at the next
      // touch anywhere: the wheel stays where it was
      if (!isAt(homeRef.current)) turnTo(homeRef.current, false);
      draw();
      return;
    }
    draw();
    const next = monthAt(wheel.scrollLeft, months.length);
    if (next !== front) {
      setFront(next);
      hapticKeyPress();
    }
    if (goalRef.current !== null && isAt(goalRef.current)) {
      goalRef.current = null;
      isHandRef.current = isTouchedRef.current;
    }
    rest(wheel.scrollLeft);
  };

  // A busy phone can be late with the news that the wheel still turns
  const rest = (scrolled: number) => {
    clearTimeout(restRef.current);
    restRef.current = setTimeout(() => {
      const now = wheelRef.current?.scrollLeft ?? scrolled;
      const place = monthAt(now, months.length);
      if (Math.abs(now - scrolled) >= 1) {
        rest(now);
      } else if (goalRef.current !== null) {
        // Stopped on its way
        turnTo(goalRef.current, false);
      } else {
        homeRef.current = place;
        if (isAt(place) && !isTouchedRef.current) isHandRef.current = false;
        ask(place);
      }
    }, REST_MS);
  };

  const letGo = () => {
    isTouchedRef.current = false;
    if (wheelRef.current) rest(wheelRef.current.scrollLeft);
  };

  const onTap = (place: number, event: MouseEvent<HTMLButtonElement>) => {
    const turning = turningRef.current;
    turningRef.current = null;
    const frame = frameRef.current?.getBoundingClientRect();
    if (turning !== null && event.detail > 0 && frame) {
      // Quick taps: the month under the finger is still moving, so count on
      // from the month the wheel is turning to
      const side = sideOfFrame(event.clientX - frame.left - frame.width / 2);
      const next = Math.max(0, Math.min(months.length - 1, turning + side));
      turnTo(next, true);
      ask(next);
    } else if (place === front) {
      onOpen();
    } else {
      turnTo(place, true);
      ask(place);
    }
  };

  return (
    <div
      ref={wheelRef}
      data-testid="month-wheel"
      onScroll={onScroll}
      onPointerDown={() => {
        turningRef.current = goalRef.current;
        goalRef.current = null;
      }}
      onTouchStart={() => {
        isTouchedRef.current = true;
        isHandRef.current = true;
      }}
      onTouchEnd={letGo}
      onTouchCancel={letGo}
      onWheel={() => {
        goalRef.current = null;
        isHandRef.current = true;
      }}
      className={wheelClass}
    >
      {/* Stays in place while the wheel scrolls under it */}
      <div style={{ position: 'sticky', left: 0, width: 0, height: '100%' }}>
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: `calc((100vw - ${BUTTONS_ROOM}px) / 2)`,
            height: '100%',
          }}
        >
          <span ref={frameRef} aria-hidden="true" className={frameClass} />
          {months.map((each, place) => {
            if (Math.abs(place - front) > DRAWN) return null;
            const isFront = place === front;
            const hasYear = each.slice(0, 4) !== thisYear;
            const long = monthUtils.format(each, 'MMMM yyyy', locale);
            return (
              <button
                key={each}
                type="button"
                data-place={place}
                data-month={isFront ? month : undefined}
                // Anything further is one tap on the month itself away
                tabIndex={Math.abs(place - front) > 1 ? -1 : undefined}
                aria-label={
                  isFront
                    ? t('{{month}}: choose a month and more', { month: long })
                    : place === front - 1
                      ? t('Previous month')
                      : place === front + 1
                        ? t('Next month')
                        : long
                }
                onClick={event => onTap(place, event)}
                className={itemClass}
              >
                <span className={hasYear ? raisedClass : undefined}>
                  {monthUtils.format(each, 'MMM', locale)}
                </span>
                <span className={arrowClass}>
                  <PhoneIcon name="down" size={17} weight={2.6} />
                </span>
                {hasYear && (
                  <span className={yearClass}>{each.slice(0, 4)}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      {/* Where the wheel comes to rest */}
      {months.map((each, place) => (
        <span
          key={each}
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            left: scrollFor(place),
            width: place === months.length - 1 ? '100%' : 1,
            height: 1,
            scrollSnapAlign: 'start',
          }}
        />
      ))}
    </div>
  );
}

const wheelClass = css({
  position: 'relative',
  flex: 1,
  minWidth: 0,
  height: 60,
  // From the very edge of the screen
  marginLeft: -16,
  overflowX: 'auto',
  overflowY: 'hidden',
  overscrollBehaviorX: 'contain',
  scrollSnapType: 'x mandatory',
  touchAction: 'pan-x',
  userSelect: 'none',
  WebkitUserSelect: 'none',
  maskImage:
    'linear-gradient(90deg, transparent, black 34px, black calc(100% - 44px), transparent)',
});

/** The window the wheel turns behind: what is in it is the month below. */
const frameClass = css({
  position: 'absolute',
  top: '50%',
  left: 0,
  width: FRAME_WIDTH,
  height: 44,
  transform: 'translate(-50%, -50%)',
  borderRadius: 15,
  background: gw.surfaceRaised,
});

const itemClass = cx(
  pressable,
  css({
    position: 'absolute',
    top: '50%',
    left: 0,
    // The arrow hangs beside it, so that the name itself is in the middle
    paddingRight: 20,
    paddingLeft: 4,
    textAlign: 'center',
    whiteSpace: 'nowrap',
    fontSize: 24,
    lineHeight: 1,
    color: gw.text,
    willChange: 'transform',
    transition: 'none',
  }),
);

const arrowClass = css({
  position: 'absolute',
  top: '50%',
  right: 0,
  height: 17,
  transform: 'translateY(-50%)',
  color: gw.muted,
  opacity: 'var(--in-front)',
});

/** Makes room for the year under it as the month comes to the front. */
const raisedClass = css({
  display: 'block',
  transform: 'translateY(calc(var(--in-front) * -6px))',
});

const yearClass = css({
  position: 'absolute',
  top: '50%',
  left: 4,
  right: 20,
  marginTop: 7,
  fontSize: 10.5,
  fontWeight: 600,
  letterSpacing: '0.02em',
  textAlign: 'center',
  color: gw.muted,
  opacity: 'var(--in-front)',
});
