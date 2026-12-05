import { getGoalDifference, getGoalProgress } from '#components/budget/util';

export type CategoryStatus = 'funded' | 'underfunded' | 'overspent' | 'empty';

export type PlanFilter =
  | 'all'
  | 'overspent'
  | 'underfunded'
  | 'overfunded'
  | 'available'
  | 'snoozed';

const EMOJI_PREFIX =
  /^((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:️|‍(?:\p{Extended_Pictographic}))*)\s*(.*)$/u;

/** Splits a leading emoji off a category name: "🧠 Claude" → ["🧠", "Claude"]. */
export function splitEmoji(name: string): {
  emoji: string | null;
  label: string;
} {
  const match = name.match(EMOJI_PREFIX);
  if (match && match[2]) {
    return { emoji: match[1], label: match[2] };
  }
  return { emoji: null, label: name };
}

export type CategoryNumbers = {
  budgeted: number;
  spent: number;
  balance: number;
  goal: number | null;
  isLongGoal: boolean;
  /** The target is snoozed this month: it asks for nothing. */
  isSnoozed?: boolean;
};

/** Status, bar fill and hint for one category in one month, YNAB style. */
export function describeCategory(
  { budgeted, spent, balance, goal, isLongGoal, isSnoozed }: CategoryNumbers,
  decimalPlaces = 2,
) {
  const hasTarget = goal != null && goal > 0;
  const snoozed = hasTarget && isSnoozed === true;
  const have = isLongGoal ? balance : budgeted;
  const outflow = Math.max(0, -spent);

  if (balance < 0) {
    return {
      status: 'overspent' as CategoryStatus,
      progress: 100,
      need: 0,
      outflow,
      snoozed,
    };
  }

  if (goal != null && goal > 0 && !snoozed) {
    const difference = getGoalDifference(have, goal, decimalPlaces);
    if (difference < 0) {
      return {
        status: 'underfunded' as CategoryStatus,
        progress: getGoalProgress(have, goal, decimalPlaces),
        need: -difference,
        outflow,
        snoozed,
      };
    }
  }

  if (budgeted === 0 && balance === 0) {
    return {
      status: 'empty' as CategoryStatus,
      progress: 0,
      need: 0,
      outflow,
      snoozed,
    };
  }

  // Funded: the bar shows how much of what was assigned has been spent,
  // or full when nothing has been spent yet.
  const progress =
    outflow > 0 && budgeted > 0
      ? Math.min(100, Math.round(((budgeted - outflow) / budgeted) * 100))
      : 100;
  return {
    status: 'funded' as CategoryStatus,
    progress,
    need: 0,
    outflow,
    snoozed,
  };
}

export function matchesFilter(
  filter: PlanFilter,
  status: CategoryStatus,
  numbers: CategoryNumbers,
) {
  switch (filter) {
    case 'overspent':
      return status === 'overspent';
    case 'underfunded':
      return status === 'underfunded' || status === 'overspent';
    case 'overfunded':
      return (
        numbers.goal != null &&
        numbers.goal > 0 &&
        (numbers.isLongGoal ? numbers.balance : numbers.budgeted) > numbers.goal
      );
    case 'available':
      return numbers.balance > 0;
    case 'snoozed':
      return numbers.isSnoozed === true;
    default:
      return true;
  }
}
