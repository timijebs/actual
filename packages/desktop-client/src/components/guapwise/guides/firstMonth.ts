import type { GuideId } from './guideIds';

/** Where someone starts from: it decides which steps they see. */
export const FIRST_MONTH_PATHS = ['new', 'budgeted', 'switching'] as const;
export type FirstMonthPath = (typeof FIRST_MONTH_PATHS)[number];

export type FirstMonthStep = {
  id: string;
  /** The day of the guided month it comes up; the first day is 1. */
  day: number;
  guide: GuideId;
  /** Left out: everyone gets it. */
  paths?: readonly FirstMonthPath[];
};

/** The guided first month, in order. The ids are saved, so they stay. */
export const FIRST_MONTH_STEPS = [
  { id: 'what-is', day: 1, guide: 'what-a-budget-is', paths: ['new'] },
  { id: 'names', day: 1, guide: 'switching', paths: ['switching'] },
  { id: 'accounts', day: 1, guide: 'first-account' },
  { id: 'transactions', day: 1, guide: 'bring-transactions' },
  // Before sorting: that is when the categories get used
  {
    id: 'categories',
    day: 2,
    guide: 'categories',
    paths: ['new', 'budgeted'],
  },
  { id: 'sort', day: 2, guide: 'sort-transactions' },
  { id: 'assign', day: 3, guide: 'first-budget' },
  { id: 'bills', day: 4, guide: 'scheduled-bills' },
  { id: 'targets', day: 5, guide: 'targets' },
  { id: 'weekly', day: 8, guide: 'weekly-five' },
  { id: 'overspending', day: 10, guide: 'overspending' },
  { id: 'later', day: 15, guide: 'money-for-later' },
  { id: 'insights', day: 17, guide: 'insights' },
  { id: 'buffer', day: 22, guide: 'buffer-days' },
  { id: 'close', day: 28, guide: 'changing-the-plan' },
] as const satisfies readonly FirstMonthStep[];

export type FirstMonthStepId = (typeof FIRST_MONTH_STEPS)[number]['id'];

export type FirstMonthState = {
  /** Null until they choose; the card then asks. */
  path: FirstMonthPath | null;
  /** The day they chose ("2026-12-30"). */
  startedAt: string | null;
  done: FirstMonthStepId[];
  skipped: FirstMonthStepId[];
  /** Put away: it stays in Guides, and can come back. */
  isHidden: boolean;
  /** They read the last card. */
  isFinished: boolean;
};

export const NEW_FIRST_MONTH: FirstMonthState = {
  path: null,
  startedAt: null,
  done: [],
  skipped: [],
  isHidden: false,
  isFinished: false,
};

function stepIds(value: unknown): FirstMonthStepId[] {
  return Array.isArray(value)
    ? FIRST_MONTH_STEPS.map(step => step.id).filter(id => value.includes(id))
    : [];
}

/** Reads what was saved. Null when it never came up, or isn't readable. */
export function parseFirstMonth(
  value: string | undefined,
): FirstMonthState | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<
      Record<keyof FirstMonthState, unknown>
    > | null;
    if (typeof parsed !== 'object' || parsed === null) return null;
    return {
      path: FIRST_MONTH_PATHS.find(path => path === parsed.path) ?? null,
      startedAt:
        typeof parsed.startedAt === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(parsed.startedAt)
          ? parsed.startedAt
          : null,
      done: stepIds(parsed.done),
      skipped: stepIds(parsed.skipped),
      isHidden: parsed.isHidden === true,
      isFinished: parsed.isFinished === true,
    };
  } catch {
    return null;
  }
}

export function stepsForPath(path: FirstMonthPath) {
  return FIRST_MONTH_STEPS.filter(
    step =>
      !('paths' in step) ||
      (step.paths as readonly FirstMonthPath[]).includes(path),
  );
}

/** What GuapWise can see for itself about how far someone has come. */
export type FirstMonthFacts = {
  accounts: number;
  /** Transactions other than starting balances. */
  transactions: number;
  categorised: number;
  /** Null while it isn't known yet. */
  uncategorised: number | null;
  /** Unassigned this month, integer cents; null while it isn't known yet. */
  unassigned: number | null;
  /** Assigned this month, integer cents. */
  assigned: number;
  schedules: number;
  targets: number;
  datedTargets: number;
  hasMovedMoney: boolean;
  read: readonly GuideId[];
};

/** The steps that are done, going by the budget itself. */
export function doneByFacts(facts: FirstMonthFacts): FirstMonthStepId[] {
  const hasRead = (guide: GuideId) => facts.read.includes(guide);
  const done: Record<FirstMonthStepId, boolean> = {
    'what-is': hasRead('what-a-budget-is'),
    names: hasRead('switching'),
    accounts: facts.accounts > 0,
    transactions: facts.transactions > 0,
    sort:
      facts.categorised >= 10 ||
      (facts.categorised > 0 && facts.uncategorised === 0),
    categories: hasRead('categories'),
    // A little left over, or already set aside for next month, is fine
    assign:
      facts.unassigned !== null &&
      facts.assigned > 0 &&
      facts.unassigned >= 0 &&
      facts.unassigned <= facts.assigned * 0.05,
    bills: facts.schedules > 0,
    targets: facts.targets > 0,
    weekly: hasRead('weekly-five'),
    overspending: hasRead('overspending') || facts.hasMovedMoney,
    later: facts.datedTargets > 0,
    // Marked when Insights is opened
    insights: false,
    buffer: hasRead('buffer-days'),
    close: hasRead('changing-the-plan'),
  };
  return FIRST_MONTH_STEPS.map(step => step.id).filter(id => done[id]);
}

function daysBetween(from: string, to: string) {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );
}

export type FirstMonthProgress = {
  steps: Array<
    (typeof FIRST_MONTH_STEPS)[number] & {
      isDone: boolean;
      isSkipped: boolean;
    }
  >;
  doneCount: number;
  /** The step to do now or next; null when all are done or skipped. */
  current: (typeof FIRST_MONTH_STEPS)[number] | null;
  /** Days until the current step comes up; 0 when it is time. */
  daysUntil: number;
};

export function firstMonthProgress(
  state: FirstMonthState,
  today: string,
): FirstMonthProgress | null {
  if (!state.path) return null;
  const steps = stepsForPath(state.path).map(step => ({
    ...step,
    isDone: state.done.includes(step.id),
    isSkipped: state.skipped.includes(step.id),
  }));
  const current = steps.find(step => !step.isDone && !step.isSkipped) ?? null;
  const day = state.startedAt ? daysBetween(state.startedAt, today) + 1 : 1;
  return {
    steps,
    doneCount: steps.filter(step => step.isDone).length,
    current,
    daysUntil: current ? Math.max(0, current.day - day) : 0,
  };
}

/** A budget this young is somebody's first month. */
const NEW_BUDGET_DAYS = 35;

/**
 * Whether to offer the guided month without being asked: in a new budget,
 * or right after bringing one over. A budget with a longer history belongs
 * to someone who knows their way around; they can start it from Guides.
 */
export function shouldOfferFirstMonth({
  oldestTransaction,
  today,
  wasJustImported,
}: {
  oldestTransaction: string | null;
  today: string;
  wasJustImported: boolean;
}) {
  return (
    wasJustImported ||
    oldestTransaction === null ||
    daysBetween(oldestTransaction, today) <= NEW_BUDGET_DAYS
  );
}
