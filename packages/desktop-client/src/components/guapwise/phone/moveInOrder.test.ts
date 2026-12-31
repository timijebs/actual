import { describe, expect, it } from 'vitest';

import { stepCategory, stepGroup } from './moveInOrder';

const groups = [
  { id: 'bills', categories: ['rent', 'power', 'phone'] },
  { id: 'empty', categories: [] },
  { id: 'fun', categories: ['trips'] },
];

describe('moving a category one step', () => {
  it('goes past its neighbour', () => {
    expect(stepCategory(groups, 'power', 'up')).toEqual({
      groupId: 'bills',
      before: 'rent',
    });
    expect(stepCategory(groups, 'rent', 'down')).toEqual({
      groupId: 'bills',
      before: 'phone',
    });
    expect(stepCategory(groups, 'power', 'down')).toEqual({
      groupId: 'bills',
      before: null,
    });
  });

  it('goes into the next group at the edge, an empty one too', () => {
    expect(stepCategory(groups, 'phone', 'down')).toEqual({
      groupId: 'empty',
      before: null,
    });
    expect(stepCategory(groups, 'trips', 'up')).toEqual({
      groupId: 'empty',
      before: null,
    });
  });

  it('stops at both ends', () => {
    expect(stepCategory(groups, 'rent', 'up')).toBeNull();
    expect(stepCategory(groups, 'trips', 'down')).toBeNull();
    expect(stepCategory(groups, 'unknown', 'up')).toBeNull();
  });
});

describe('moving a group one step', () => {
  const ids = groups.map(group => group.id);
  it('goes past its neighbour and stops at the ends', () => {
    expect(stepGroup(ids, 'empty', 'up')).toEqual({ before: 'bills' });
    expect(stepGroup(ids, 'bills', 'down')).toEqual({ before: 'fun' });
    expect(stepGroup(ids, 'empty', 'down')).toEqual({ before: null });
    expect(stepGroup(ids, 'bills', 'up')).toBeNull();
    expect(stepGroup(ids, 'fun', 'down')).toBeNull();
  });
});
