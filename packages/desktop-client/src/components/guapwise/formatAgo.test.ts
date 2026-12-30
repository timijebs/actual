import { describe, expect, it } from 'vitest';

import { formatAgo } from './formatAgo';

describe('formatAgo', () => {
  const now = 1_800_000_000;
  const ago = (seconds: number) => formatAgo(now - seconds, 'en', now);

  it('uses the largest unit that fits', () => {
    expect(ago(20)).toBe('now');
    expect(ago(60)).toBe('1 minute ago');
    expect(ago(59 * 60)).toBe('59 minutes ago');
    expect(ago(3 * 3600 + 100)).toBe('3 hours ago');
    expect(ago(24 * 3600)).toBe('yesterday');
    expect(ago(70 * 24 * 3600)).toBe('2 months ago');
  });

  it('never points to the future when the clocks differ', () => {
    expect(ago(-90)).toBe('now');
  });
});
