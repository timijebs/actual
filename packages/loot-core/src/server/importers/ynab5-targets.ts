// GuapWise: keeps YNAB targets when a budget is imported, by turning each
// YNAB goal into Actual's own target templates.
import type { GwTarget } from '#shared/guapwise-targets';
import * as monthUtils from '#shared/months';
import type { Template } from '#types/models/templates';

import type { Category } from './ynab5-types';

/** YNAB stores money in milliunits: 21600 is 21.60. Templates use units. */
function toUnits(milliunits: number) {
  return Math.round(milliunits / 10) / 100;
}

/** The first `weekday` (0 = Sunday) on or after the start of `month`. */
function firstWeekday(month: string, weekday: number) {
  let date = monthUtils.firstDayOfMonth(month);
  for (let i = 0; i < 7; i++) {
    if (monthUtils.parseDate(date).getDay() === weekday) return date;
    date = monthUtils.addDays(date, 1);
  }
  return monthUtils.firstDayOfMonth(month);
}

/**
 * Actual's templates for one YNAB category's target, or none when it has
 * no target (or one Actual can't express, like a debt payment).
 */
export function ynabGoalToTemplates(
  category: Pick<
    Category,
    | 'goal_type'
    | 'goal_target'
    | 'goal_needs_whole_amount'
    | 'goal_cadence'
    | 'goal_cadence_frequency'
    | 'goal_day'
    | 'goal_target_month'
    | 'goal_creation_month'
  >,
  currentMonth = monthUtils.currentMonth(),
): Template[] {
  const { goal_type: type, goal_target: target } = category;
  if (!type || target == null || target <= 0) return [];
  const amount = toUnits(target);
  const base = { directive: 'template', priority: 0 } as const;

  switch (type) {
    case 'MF':
      return [{ ...base, type: 'simple', monthly: amount }];

    case 'TB':
      return [{ type: 'goal', directive: 'goal', amount }];

    case 'TBD':
      if (!category.goal_target_month) {
        return [{ type: 'goal', directive: 'goal', amount }];
      }
      return [
        {
          ...base,
          type: 'by',
          amount,
          month: monthUtils.monthFromDate(category.goal_target_month),
        },
      ];

    case 'NEED': {
      const cadence = category.goal_cadence ?? 1;
      const every = Math.max(1, category.goal_cadence_frequency ?? 1);

      if (cadence === 2) {
        // Weekly: the amount is needed on every chosen weekday.
        const weekday = category.goal_day ?? 0;
        return [
          {
            ...base,
            type: 'periodic',
            amount,
            period: { period: 'week', amount: every },
            starting: firstWeekday(
              category.goal_creation_month ?? currentMonth,
              weekday,
            ),
          },
        ];
      }

      if (cadence === 1 && every === 1) {
        // Monthly: "set aside another" adds the amount every month,
        // "refill up to" tops the category back up to it.
        return category.goal_needs_whole_amount
          ? [{ ...base, type: 'simple', monthly: amount }]
          : [
              {
                ...base,
                type: 'simple',
                limit: { amount, hold: false, period: 'monthly' },
              },
            ];
      }

      // Every few months or years: save up by the due month, then repeat.
      const isYearly = cadence === 13 || cadence === 14;
      const repeat = isYearly
        ? cadence === 14
          ? 2
          : every
        : cadence === 1
          ? every
          : cadence - 1;
      const due = category.goal_target_month
        ? monthUtils.monthFromDate(category.goal_target_month)
        : currentMonth;
      return [
        {
          ...base,
          type: 'by',
          amount,
          month: due,
          annual: isYearly,
          repeat,
        },
      ];
    }

    default:
      return [];
  }
}

type YnabGoal = Pick<
  Category,
  | 'goal_type'
  | 'goal_target'
  | 'goal_needs_whole_amount'
  | 'goal_cadence'
  | 'goal_cadence_frequency'
  | 'goal_day'
  | 'goal_target_month'
  | 'goal_creation_month'
>;

/** A day in `month`, or its last day when the month is shorter. */
function dayInMonth(month: string, day: number | null | undefined) {
  const last = monthUtils.lastDayOfMonth(month);
  if (day == null) return last;
  const clamped = Math.min(day, monthUtils.getDay(last));
  return `${month}-${String(clamped).padStart(2, '0')}`;
}

/**
 * A YNAB category's target as a GuapWise target, keeping what Actual's
 * templates can't: the due day, and whether a monthly target adds the full
 * amount or tops up. Null when it has none (or a debt payment target).
 */
export function ynabGoalToTarget(
  category: YnabGoal,
  currentMonth = monthUtils.currentMonth(),
): GwTarget | null {
  const target = ynabGoalToTargetFrom(category, currentMonth);
  // A target set in a later month (say January, while it's still December)
  // has no effect before it: it starts in the month YNAB made it.
  const created = category.goal_creation_month;
  return target && created
    ? { ...target, from: monthUtils.monthFromDate(created) }
    : target;
}

function ynabGoalToTargetFrom(
  category: YnabGoal,
  currentMonth: string,
): GwTarget | null {
  const { goal_type: type, goal_target: target } = category;
  if (!type || target == null || target <= 0) return null;
  // Milliunits to cents.
  const amount = Math.round(target / 10);
  const dueMonth = category.goal_target_month
    ? monthUtils.monthFromDate(category.goal_target_month)
    : null;

  switch (type) {
    case 'MF':
      return { cadence: 'monthly', amount, mode: 'set-aside', day: null };
    case 'TB':
      return { cadence: 'custom', amount, mode: 'balance', due: null };
    case 'TBD':
      return {
        cadence: 'custom',
        amount,
        mode: 'balance',
        due: dueMonth ? monthUtils.lastDayOfMonth(dueMonth) : null,
      };
    case 'NEED': {
      const mode = category.goal_needs_whole_amount ? 'set-aside' : 'refill';
      const cadence = category.goal_cadence ?? 1;
      const every = Math.max(1, category.goal_cadence_frequency ?? 1);
      if (cadence === 2) {
        return {
          cadence: 'weekly',
          amount,
          mode,
          weekday: category.goal_day ?? 0,
        };
      }
      if (cadence === 1 && every === 1) {
        return { cadence: 'monthly', amount, mode, day: category.goal_day };
      }
      const due = dayInMonth(dueMonth ?? currentMonth, category.goal_day);
      if (cadence === 13 && every === 1) {
        return { cadence: 'yearly', amount, mode: 'set-aside', due };
      }
      const isYearly = cadence === 13 || cadence === 14;
      return {
        cadence: 'custom',
        amount,
        mode: 'set-aside',
        due,
        repeat: isYearly
          ? { every: cadence === 14 ? 2 : every, unit: 'year' }
          : { every: cadence === 1 ? every : cadence - 1, unit: 'month' },
      };
    }
    default:
      return null;
  }
}
