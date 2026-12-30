import { getShownScheduleName } from './schedule-names';

describe('getShownScheduleName', () => {
  it.each([
    ['Rent', 'Rent'],
    ['Repeating transaction - 1798661215830', null],
    ['Gym membership - 1798661215830', 'Gym membership'],
    ['Auto-created future transaction (Jan 02, 2027) - 1798661215830', null],
    ['Flat - 2027', 'Flat - 2027'],
    [null, null],
    ['', null],
  ])('shows %s as %s', (name, shown) => {
    expect(getShownScheduleName(name)).toBe(shown);
  });
});
