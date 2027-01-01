import * as monthUtils from '@actual-app/core/shared/months';

/** How far a finger goes before it counts. */
const FAR_ENOUGH = 60;
/** A quick flick needs less: this far, at this many pixels per millisecond. */
const FLICK = 25;
const FLICK_SPEED = 0.4;

/**
 * The month a sideways swipe leads to: left is the next one, right the one
 * before. Null when the swipe was too short or there is no such month.
 */
export function monthAfterSwipe({
  month,
  start,
  end,
  deltaX,
  velocity,
}: {
  month: string;
  /** The first and last month of the budget. */
  start: string;
  end: string;
  /** Pixels moved; to the left is negative. */
  deltaX: number;
  velocity: number;
}): string | null {
  const far = Math.abs(deltaX);
  if (far < FAR_ENOUGH && !(far >= FLICK && velocity >= FLICK_SPEED)) {
    return null;
  }
  const next = monthUtils.addMonths(month, deltaX < 0 ? 1 : -1);
  return next < start || next > end ? null : next;
}
