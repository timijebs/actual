import { monthAfterSwipe } from './monthAfterSwipe';

const budget = { month: '2027-01', start: '2026-12', end: '2027-02' };

describe('monthAfterSwipe', () => {
  it('goes on with a swipe to the left and back with one to the right', () => {
    expect(monthAfterSwipe({ ...budget, deltaX: -90, velocity: 0.1 })).toBe(
      '2027-02',
    );
    expect(monthAfterSwipe({ ...budget, deltaX: 90, velocity: 0.1 })).toBe(
      '2026-12',
    );
  });

  it('takes a short swipe only when it is a quick one', () => {
    expect(
      monthAfterSwipe({ ...budget, deltaX: -40, velocity: 0.1 }),
    ).toBeNull();
    expect(monthAfterSwipe({ ...budget, deltaX: -40, velocity: 0.8 })).toBe(
      '2027-02',
    );
    expect(monthAfterSwipe({ ...budget, deltaX: -10, velocity: 2 })).toBeNull();
  });

  it('stops at the first and the last month', () => {
    const swipe = { velocity: 1, start: '2026-12', end: '2027-02' };
    expect(
      monthAfterSwipe({ ...swipe, month: '2027-02', deltaX: -200 }),
    ).toBeNull();
    expect(
      monthAfterSwipe({ ...swipe, month: '2026-12', deltaX: 200 }),
    ).toBeNull();
  });
});
