/** How far a finger turns the wheel for one month, in pixels. */
const MONTH_WIDTH = 74;
/** Months further back stand closer together, as on a round wheel. */
const FURTHER_WIDTH = 48;
/** The frame around the month in front. */
export const FRAME_WIDTH = 92;

/** How far the wheel is scrolled with this month in front. */
export function scrollFor(place: number): number {
  return place * MONTH_WIDTH;
}

/** The month in front of a wheel scrolled this far, out of `count`. */
export function monthAt(scrolled: number, count: number): number {
  return Math.max(0, Math.min(count - 1, Math.round(scrolled / MONTH_WIDTH)));
}

/** Where a month stands, and how big and bright it is there. */
export function placeOnWheel(place: number, scrolled: number) {
  const away = place - scrolled / MONTH_WIDTH;
  const near = Math.min(1, Math.abs(away));
  const further = Math.max(0, Math.abs(away) - 1);
  return {
    /** From the middle, in pixels; to the left is negative. */
    x: Math.sign(away) * (near * MONTH_WIDTH + further * FURTHER_WIDTH),
    scale: 1 - 0.36 * near,
    opacity: Math.max(0, 1 - 0.4 * near - 0.18 * further),
    /** 1 in front, 0 from the next month on. */
    inFront: 1 - near,
  };
}

/** Where a tap lands, this far from the middle: -1 before the frame, 1 after. */
export function sideOfFrame(fromMiddle: number): -1 | 0 | 1 {
  if (Math.abs(fromMiddle) <= FRAME_WIDTH / 2) return 0;
  return fromMiddle < 0 ? -1 : 1;
}
