/**
 * The guide of the demo: five things to try, each on the real screens. They
 * tick themselves off, whether someone follows "Show me" or finds their own
 * way.
 */
export const DEMO_STEPS = [
  'place',
  'buy',
  'move',
  'ahead',
  'insights',
] as const;
export type DemoStepId = (typeof DEMO_STEPS)[number];

/** What the demo's budget looks like right now. */
export type DemoFacts = {
  /** Integer cents. */
  unassigned: number;
  payments: number;
  /** Lines in this month's list of money moves. */
  moves: number;
};

export type DemoPlace = {
  isForecast: boolean;
  pathname: string;
  /** The open Insights tab, as in the address. */
  tab: string | null;
};

/** The steps that are done, going by the budget and the screen in view. */
export function demoStepsDone(
  start: DemoFacts,
  now: DemoFacts,
  { isForecast, pathname, tab }: DemoPlace,
): DemoStepId[] {
  const isInsights = pathname.startsWith('/reports');
  const done: Record<DemoStepId, boolean> = {
    // A forecast is a copy: what happens in it is not the budget's
    place: !isForecast && now.unassigned === 0,
    buy: !isForecast && now.payments > start.payments,
    move: !isForecast && now.moves > start.moves,
    ahead: isForecast || (isInsights && tab === 'outlook'),
    insights: isInsights && tab !== 'outlook',
  };
  return DEMO_STEPS.filter(id => done[id]);
}

/** The next thing to try, or null after the last one. */
export function nextDemoStep(
  done: readonly DemoStepId[],
  skipped: readonly DemoStepId[],
): DemoStepId | null {
  return (
    DEMO_STEPS.find(id => !done.includes(id) && !skipped.includes(id)) ?? null
  );
}
