import type { TargetResult } from '@actual-app/core/shared/guapwise-targets';

export type CategoryStatus = 'funded' | 'underfunded' | 'overspent' | 'empty';

export type PlanFilter =
  | 'all'
  | 'overspent'
  | 'underfunded'
  | 'overfunded'
  | 'available'
  | 'snoozed';

// A flag is two letters, a skin tone follows its emoji, and joiners (\u200D)
// tie several into one, such as a family
const EMOJI_PREFIX =
  /^(\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|\uFE0F|\u200D\p{Extended_Pictographic}|[\u{E0020}-\u{E007F}])*)\s*(.*)$/u;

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
  /** What the category's target asks for this month; null with none. */
  target: TargetResult | null;
  /** The target is snoozed this month: it asks for nothing. */
  isSnoozed?: boolean;
  /**
   * Scheduled transactions still to come this month, integer cents
   * (spending is negative). A category without a target asks for them.
   */
  bills?: number;
};

/**
 * Status, bar fill and hint for one category in one month, YNAB style. A
 * category with no target still needs money for scheduled bills that what's
 * available won't cover (`forBills`); with a target, the target decides.
 */
export function describeCategory({
  budgeted,
  spent,
  balance,
  target,
  isSnoozed,
  bills = 0,
}: CategoryNumbers) {
  const hasTarget = target != null && target.amount > 0;
  const snoozed = target != null && isSnoozed === true;
  const outflow = Math.max(0, -spent);
  const forBills = false;
  // Everything this category had is spent, and nothing more is asked for
  const isSpent = balance === 0 && outflow > 0;

  if (balance < 0) {
    return {
      status: 'overspent' as CategoryStatus,
      progress: 100,
      need: 0,
      outflow,
      snoozed,
      forBills,
      isSpent: false,
    };
  }

  if (target && hasTarget && !snoozed && target.need > 0) {
    return {
      status: 'underfunded' as CategoryStatus,
      progress: target.progress,
      need: target.need,
      outflow,
      snoozed,
      forBills,
      isSpent: false,
    };
  }

  const billGap = target == null && isSnoozed !== true ? -bills - balance : 0;
  if (billGap > 0) {
    return {
      status: 'underfunded' as CategoryStatus,
      progress: Math.max(0, Math.min(99, Math.round((balance / -bills) * 100))),
      need: billGap,
      outflow,
      snoozed,
      forBills: true,
      isSpent: false,
    };
  }

  // Nothing left and nothing asked for (no target, or paused): grey, even
  // when money was assigned and all spent.
  if (balance === 0 && (budgeted === 0 || !hasTarget || snoozed)) {
    return {
      status: 'empty' as CategoryStatus,
      progress: target?.isBalance ? target.progress : isSpent ? 100 : 0,
      need: 0,
      outflow,
      snoozed,
      forBills,
      isSpent,
    };
  }

  // Funded: a balance target shows the whole way to its amount; others show
  // how much of what it had, carried over included, is left: full while
  // nothing is spent and full again once the job is done to the last cent.
  const progress = target?.isBalance
    ? target.progress
    : outflow > 0 && !isSpent
      ? Math.round((balance / (balance + outflow)) * 100)
      : 100;
  return {
    status: 'funded' as CategoryStatus,
    progress,
    need: 0,
    outflow,
    snoozed,
    forBills,
    isSpent,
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
        numbers.target != null &&
        numbers.target.amount > 0 &&
        numbers.target.funded > numbers.target.amount
      );
    case 'available':
      return numbers.balance > 0;
    case 'snoozed':
      return numbers.isSnoozed === true;
    default:
      return true;
  }
}
