import { describe, expect, it } from 'vitest';

import { neighbour } from './accountOrder';

describe('the account beside this one', () => {
  const ids = ['bank', 'savings', 'loan'];

  it('goes along the list, and round again at the ends', () => {
    expect(neighbour(ids, 'bank', 1)).toBe('savings');
    expect(neighbour(ids, 'savings', -1)).toBe('bank');
    expect(neighbour(ids, 'loan', 1)).toBe('bank');
    expect(neighbour(ids, 'bank', -1)).toBe('loan');
  });

  it('enters the list from a screen that is not in it', () => {
    expect(neighbour(ids, 'all', 1)).toBe('bank');
    expect(neighbour(ids, 'all', -1)).toBe('loan');
    expect(neighbour(ids, undefined, 1)).toBe('bank');
  });

  it('stays put when there is no other', () => {
    expect(neighbour(['bank'], 'bank', 1)).toBeNull();
    expect(neighbour([], 'all', 1)).toBeNull();
    expect(neighbour([], 'all', -1)).toBeNull();
  });
});
