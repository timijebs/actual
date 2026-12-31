import { firstDayFor } from '#components/guapwise/starterSetup';

const FIRST_DAY_OF_WEEK_NAMES = [
  'sun',
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
] as const;

export type FirstDayOfWeek = (typeof FIRST_DAY_OF_WEEK_NAMES)[number];

/** 0 is Sunday. Until one is chosen in Settings, it is the browser's own. */
export function getFirstDayOfWeekIdx(idx: string | undefined): number {
  return parseInt(idx || firstDayFor(navigator.language) || '0', 10) || 0;
}

export function getFirstDayOfWeek(idx: string | undefined): FirstDayOfWeek {
  return FIRST_DAY_OF_WEEK_NAMES[getFirstDayOfWeekIdx(idx)];
}
