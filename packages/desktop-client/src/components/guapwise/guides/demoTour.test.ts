import { demoStepsDone, nextDemoStep } from './demoTour';

const start = { unassigned: 3707, payments: 200, moves: 0 };
const budget = { isForecast: false, pathname: '/budget', tab: null };

describe('the guide of the demo', () => {
  it('starts with nothing done', () => {
    expect(demoStepsDone(start, start, budget)).toEqual([]);
    expect(nextDemoStep([], [])).toBe('place');
  });

  it('ticks what happened in the budget', () => {
    const now = { unassigned: 0, payments: 201, moves: 1 };
    expect(demoStepsDone(start, now, budget)).toEqual(['place', 'buy', 'move']);
  });

  it('only counts the last of the money once all of it is placed', () => {
    for (const unassigned of [2707, -100]) {
      expect(demoStepsDone(start, { ...start, unassigned }, budget)).toEqual(
        [],
      );
    }
  });

  it('does not count what is done in a forecast', () => {
    const now = { unassigned: 0, payments: 201, moves: 1 };
    expect(demoStepsDone(start, now, { ...budget, isForecast: true })).toEqual([
      'ahead',
    ]);
  });

  it('tells looking ahead from looking back in Insights', () => {
    const insights = { ...budget, pathname: '/reports' };
    expect(demoStepsDone(start, start, insights)).toEqual(['insights']);
    expect(
      demoStepsDone(start, start, { ...insights, tab: 'outlook' }),
    ).toEqual(['ahead']);
  });

  it('goes on to the first thing that is neither done nor skipped', () => {
    expect(nextDemoStep(['later', 'buy'], ['place'])).toBe('move');
    expect(
      nextDemoStep(['place', 'later', 'buy', 'move', 'ahead'], ['insights']),
    ).toBeNull();
  });
});
