import { describe, expect, it } from 'vitest';

import {
  cleanToken,
  looksLikeFullPlan,
  problemForStatus,
  readPlanList,
  sortPlans,
} from './guapwise-token-import';

const token = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0';

describe('cleanToken', () => {
  it('accepts a plain token and tidies a pasted one', () => {
    expect(cleanToken(token)).toBe(token);
    expect(cleanToken(`  ${token}\n`)).toBe(token);
    expect(cleanToken(`Bearer ${token}`)).toBe(token);
    expect(cleanToken(`"${token}"`)).toBe(token);
  });

  it('refuses things that are not tokens', () => {
    expect(cleanToken('')).toBeNull();
    expect(cleanToken('short')).toBeNull();
    expect(cleanToken(`${token} ${token}`)).toBeNull();
    expect(cleanToken('https://example.com/' + token)).toBeNull();
  });
});

describe('readPlanList', () => {
  const id = '8b8f26f3-236a-4ab9-8af0-4fe50c504955';
  it('reads the new name and the old one', () => {
    const item = { id, name: 'My plan', last_modified_on: '2026-12-05T00:00Z' };
    expect(readPlanList({ data: { plans: [item] } })).toEqual([
      { id, name: 'My plan', lastModified: '2026-12-05T00:00Z' },
    ]);
    expect(readPlanList({ data: { budgets: [{ id, name: 'Old' }] } })).toEqual([
      { id, name: 'Old', lastModified: null },
    ]);
  });

  it('skips entries that are not budgets', () => {
    expect(
      readPlanList({ data: { plans: [{ id: 'nope', name: 'x' }, 7, null] } }),
    ).toEqual([]);
    expect(readPlanList(null)).toEqual([]);
    expect(readPlanList({ data: {} })).toEqual([]);
  });
});

describe('problems and sorting', () => {
  it('maps what the old app says', () => {
    expect(problemForStatus(401)).toBe('bad-token');
    expect(problemForStatus(429)).toBe('rate-limit');
    expect(problemForStatus(503)).toBe('unavailable');
    expect(problemForStatus(418)).toBe('unknown');
  });

  it('puts the newest budget first', () => {
    const plans = [
      { id: 'a', name: 'A', lastModified: '2025-01-01T00:00Z' },
      { id: 'b', name: 'B', lastModified: '2026-01-01T00:00Z' },
      { id: 'c', name: 'C', lastModified: null },
    ];
    expect(sortPlans(plans).map(p => p.id)).toEqual(['b', 'a', 'c']);
  });

  it('checks a downloaded budget has what the import needs', () => {
    expect(
      looksLikeFullPlan({
        data: { plan: { accounts: [], transactions: [], months: [] } },
      }),
    ).toBe(true);
    expect(looksLikeFullPlan({ data: { plan: {} } })).toBe(false);
  });
});
