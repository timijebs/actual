const STEPS = [
  ['month', 30 * 24 * 60 * 60],
  ['day', 24 * 60 * 60],
  ['hour', 60 * 60],
  ['minute', 60],
] as const;

/** "3 hours ago" for a moment in epoch seconds; "now" under a minute. */
export function formatAgo(
  seconds: number,
  language: string,
  now = Date.now() / 1000,
): string {
  const format = new Intl.RelativeTimeFormat(language || 'en', {
    numeric: 'auto',
  });
  const ago = Math.max(0, now - seconds);
  const step = STEPS.find(([, size]) => ago >= size);
  return step
    ? format.format(-Math.floor(ago / step[1]), step[0])
    : format.format(0, 'second');
}
