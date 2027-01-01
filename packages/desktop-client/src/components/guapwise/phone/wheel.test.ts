import { monthAt, placeOnWheel, scrollFor, sideOfFrame } from './wheel';

describe('the wheel of months', () => {
  it('has the month in front that it was scrolled to', () => {
    expect(monthAt(scrollFor(7), 24)).toBe(7);
    // Until it is more than half way to the next one
    expect(monthAt(scrollFor(7) + 30, 24)).toBe(7);
    expect(monthAt(scrollFor(7) + 45, 24)).toBe(8);
  });

  it('stays on the first and last month when pulled past them', () => {
    expect(monthAt(-120, 24)).toBe(0);
    expect(monthAt(scrollFor(30), 24)).toBe(23);
  });

  it('draws the month in front biggest, the others on their own side', () => {
    const [before, front, after, later] = [4, 5, 6, 7].map(place =>
      placeOnWheel(place, scrollFor(5)),
    );
    expect(front).toEqual({ x: 0, scale: 1, opacity: 1, inFront: 1 });
    expect(before.x).toBe(-after.x);
    expect(after.scale).toBeLessThan(1);
    expect(later.x).toBeGreaterThan(after.x);
    expect(later.opacity).toBeLessThan(after.opacity);
  });

  it('knows on which side of the frame a quick tap lands', () => {
    expect(sideOfFrame(-70)).toBe(-1);
    expect(sideOfFrame(12)).toBe(0);
    expect(sideOfFrame(70)).toBe(1);
  });
});
