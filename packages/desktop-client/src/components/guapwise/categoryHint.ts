import * as monthUtils from '@actual-app/core/shared/months';
import type { TFunction } from 'i18next';

import type { UseFormatResult } from '#hooks/useFormat';

import { describeCategory } from './planUtils';
import type { CategoryNumbers } from './planUtils';
import { gw } from './tokens';
import type { Upcoming } from './useUpcoming';

export type HintTone = 'quiet' | 'need' | 'over' | 'soft';

/** A hint's colour, the same on the laptop and the phone. */
export const hintColours: Record<HintTone, string> = {
  quiet: gw.muted,
  need: gw.gold,
  over: gw.red,
  soft: gw.lilac,
};

/**
 * What an underfunded row says: how much, and by when. One wording while
 * nothing is in yet, another once it has started.
 */
function targetHint(
  t: TFunction,
  amount: string,
  numbers: CategoryNumbers,
  month: string,
) {
  const dueDay = numbers.target?.dueDay ?? null;
  const hasStarted = (numbers.target?.funded ?? 0) > 0;
  // The target itself is in: what's missing is for Pay in N instalments.
  const extra = numbers.target?.extra ?? 0;
  if (
    numbers.target &&
    extra > 0 &&
    numbers.target.funded >= numbers.target.amount - extra
  ) {
    return hasStarted
      ? t('{{amount}} more for Pay in N', { amount })
      : t('Needs {{amount}} for Pay in N', { amount });
  }
  if (dueDay != null) {
    const day = monthUtils.format(
      `${month}-${String(dueDay).padStart(2, '0')}`,
      'do',
    );
    return hasStarted
      ? t('{{amount}} more by the {{day}}', { amount, day })
      : t('Needs {{amount}} by the {{day}}', { amount, day });
  }
  return hasStarted
    ? t('{{amount}} to go this month', { amount })
    : t('Needs {{amount}} this month', { amount });
}

/**
 * The short line a category's row says about its month: what it needs, what
 * it spent, or that it is paused. Null when there is nothing to say.
 */
export function categoryHint(
  t: TFunction,
  format: UseFormatResult,
  numbers: CategoryNumbers,
  upcoming: Upcoming[],
  month: string,
): { text: string | null; tone: HintTone } {
  const { status, need, outflow, snoozed, forBills, isSpent } =
    describeCategory(numbers);
  const money = (amount: number) => format(amount, 'financial');

  if (status === 'underfunded' && forBills) {
    // No target, but this month's scheduled bills aren't covered yet.
    return {
      text:
        numbers.balance > 0
          ? t('{{amount}} more for upcoming bills', { amount: money(need) })
          : t('Needs {{amount}} for upcoming bills', { amount: money(need) }),
      tone: 'need',
    };
  }
  if (status === 'underfunded') {
    return { text: targetHint(t, money(need), numbers, month), tone: 'need' };
  }
  if (status === 'overspent') {
    return {
      text: t('Overspent {{amount}}', { amount: money(-numbers.balance) }),
      tone: 'over',
    };
  }
  if (snoozed) {
    return { text: t('Paused'), tone: 'soft' };
  }
  if (numbers.target?.eventually) {
    return {
      text: t('{{amount}} needed eventually', {
        amount: money(numbers.target.eventually),
      }),
      tone: 'quiet',
    };
  }
  if (upcoming.length > 0 && numbers.target == null) {
    // Bills scheduled for later this month, so they don't surprise. With a
    // target, its status says more.
    const total = upcoming.reduce((sum, item) => sum + item.amount, 0);
    return {
      text: t('{{amount}} upcoming', { amount: money(-total) }),
      tone: 'soft',
    };
  }
  if (isSpent) {
    return { text: t('All spent'), tone: 'quiet' };
  }
  if (status === 'funded' && outflow > 0) {
    return {
      text: t('{{spent}} of {{total}} spent', {
        spent: money(outflow),
        // With what was carried over, or it reads as spent too much
        total: money(numbers.balance + outflow),
      }),
      tone: 'quiet',
    };
  }
  if (status === 'funded' && numbers.target != null) {
    return { text: t('Funded'), tone: 'quiet' };
  }
  return { text: null, tone: 'quiet' };
}
