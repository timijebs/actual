import { fittingSize } from './FitText';

describe('fittingSize', () => {
  const size = { min: 6, max: 12 };

  it('stays at its full size while there is room', () => {
    expect(fittingSize({ ...size, text: 80, room: 80 })).toBe(12);
  });

  it('shrinks just enough, and never below the smallest', () => {
    expect(fittingSize({ ...size, text: 100, room: 80 })).toBe(9.6);
    expect(fittingSize({ ...size, text: 1000, room: 80 })).toBe(6);
  });

  it('is left alone while it is not on the screen', () => {
    expect(fittingSize({ ...size, text: 100, room: 0 })).toBe(12);
  });
});
