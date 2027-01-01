/**
 * The guide of the demo: what zero-based budgeting is, in six things to try
 * on the real screens. They tick themselves off, whether someone follows
 * "Show me" or finds their own way.
 */
export const DEMO_STEPS = [
  'place',
  'later',
  'buy',
  'move',
  'ahead',
  'insights',
] as const;
export type DemoStepId = (typeof DEMO_STEPS)[number];

/**
 * The ones that change the budget. After each comes a word on why it matters;
 * the others are only looked at, and say it while they are looked at.
 */
const DEMO_TASKS = ['place', 'buy', 'move'] as const;
export type DemoTaskId = (typeof DEMO_TASKS)[number];

export function isDemoTask(id: DemoStepId): id is DemoTaskId {
  return DEMO_TASKS.some(task => task === id);
}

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
    // Nothing to see it by: done once its "Show me" was read
    later: false,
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
