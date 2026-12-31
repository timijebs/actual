import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import { getUpcomingDays } from '@actual-app/core/shared/schedules';
import type {
  RecurConfig,
  RuleActionEntity,
  RuleConditionEntity,
  ScheduleEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';
import { addDays, addMonths, addWeeks, addYears } from 'date-fns';

export function isFutureTransaction(transaction: TransactionEntity): boolean {
  const today = monthUtils.currentDay();
  return transaction.date > today;
}

export function calculateFutureTransactionInfo(
  transaction: TransactionEntity,
  upcomingLength: string,
) {
  const today = monthUtils.currentDay();
  const upcomingDays = getUpcomingDays(upcomingLength, today);
  const daysUntilTransaction = monthUtils.differenceInCalendarDays(
    transaction.date,
    today,
  );
  const isBeyondWindow = daysUntilTransaction > upcomingDays;

  return { isBeyondWindow, daysUntilTransaction, upcomingDays };
}

/** GuapWise: how often a transaction repeats, as YNAB offers it. */
export type RepeatChoice =
  | 'never'
  | 'weekly'
  | 'every-other-week'
  | 'every-4-weeks'
  | 'monthly'
  | 'every-other-month'
  | 'every-3-months'
  | 'twice-a-year'
  | 'yearly';

const REPEATS: Record<
  Exclude<RepeatChoice, 'never'>,
  { frequency: RecurConfig['frequency']; interval: number }
> = {
  weekly: { frequency: 'weekly', interval: 1 },
  'every-other-week': { frequency: 'weekly', interval: 2 },
  'every-4-weeks': { frequency: 'weekly', interval: 4 },
  monthly: { frequency: 'monthly', interval: 1 },
  'every-other-month': { frequency: 'monthly', interval: 2 },
  'every-3-months': { frequency: 'monthly', interval: 3 },
  'twice-a-year': { frequency: 'monthly', interval: 6 },
  yearly: { frequency: 'yearly', interval: 1 },
};

/** The date `steps` repeats after `date`. */
export function nextRepeatDate(
  date: string,
  repeat: Exclude<RepeatChoice, 'never'>,
  steps = 1,
): string {
  const { frequency, interval } = REPEATS[repeat];
  const parsed = monthUtils.parseDate(date);
  const n = interval * steps;
  return monthUtils.dayFromDate(
    frequency === 'weekly'
      ? addWeeks(parsed, n)
      : frequency === 'yearly'
        ? addYears(parsed, n)
        : frequency === 'daily'
          ? addDays(parsed, n)
          : addMonths(parsed, n),
  );
}

export async function createSingleTimeScheduleFromTransaction(
  transaction: TransactionEntity,
  /** GuapWise: a repeating schedule from `start` instead of a single date. */
  repeat?: { choice: Exclude<RepeatChoice, 'never'>; start: string },
): Promise<ScheduleEntity['id']> {
  const conditions: RuleConditionEntity[] = [
    repeat
      ? {
          op: 'isapprox',
          field: 'date',
          value: {
            start: repeat.start,
            ...REPEATS[repeat.choice],
            // Paid on the 31st: on 28 February, then on 31 March again
            patterns:
              REPEATS[repeat.choice].frequency === 'monthly' &&
              monthUtils.getDay(transaction.date) >
                monthUtils.getDay(repeat.start)
                ? [{ type: 'day', value: monthUtils.getDay(transaction.date) }]
                : [],
            skipWeekend: false,
            weekendSolveMode: 'after',
            endMode: 'never',
          } satisfies RecurConfig,
        }
      : { op: 'is', field: 'date', value: transaction.date },
  ];

  const actions: RuleActionEntity[] = [];

  if (transaction.amount != null) {
    conditions.push({ op: 'is', field: 'amount', value: transaction.amount });
  }
  if (transaction.payee != null && transaction.payee !== '') {
    conditions.push({ op: 'is', field: 'payee', value: transaction.payee });
  }
  if (transaction.account != null && transaction.account !== '') {
    conditions.push({ op: 'is', field: 'account', value: transaction.account });
  }

  if (transaction.is_parent && transaction.subtransactions) {
    if (transaction.notes) {
      actions.push({
        op: 'set',
        field: 'notes',
        value: transaction.notes,
        options: {
          splitIndex: 0,
        },
      });
    }

    transaction.subtransactions.forEach((split, index) => {
      const splitIndex = index + 1;

      actions.push({
        op: 'set',
        field: 'payee',
        value: split.payee || null,
        options: {
          splitIndex,
        },
      });

      if (split.amount != null) {
        actions.push({
          op: 'set-split-amount',
          value: split.amount,
          options: {
            splitIndex,
            method: 'fixed-amount',
          },
        });
      }

      if (split.category) {
        actions.push({
          op: 'set',
          field: 'category',
          value: split.category,
          options: {
            splitIndex,
          },
        });
      }

      if (split.notes) {
        actions.push({
          op: 'set',
          field: 'notes',
          value: split.notes,
          options: {
            splitIndex,
          },
        });
      }
    });
  } else {
    if (transaction.category) {
      actions.push({
        op: 'set',
        field: 'category',
        value: transaction.category,
      });
    }

    if (transaction.notes) {
      actions.push({
        op: 'set',
        field: 'notes',
        value: transaction.notes,
      });
    }
  }

  const formattedDate = monthUtils.format(transaction.date, 'MMM dd, yyyy');
  const timestamp = Date.now();
  const scheduleName = repeat
    ? `${transaction.notes || 'Repeating transaction'} - ${timestamp}`
    : `Auto-created future transaction (${formattedDate}) - ${timestamp}`;

  const scheduleId = await send('schedule/create', {
    conditions,
    schedule: {
      posts_transaction: true,
      name: scheduleName,
    },
  });

  if (actions.length > 0) {
    const schedules = await send(
      'query',
      q('schedules').filter({ id: scheduleId }).select('rule').serialize(),
    );

    const ruleId = schedules?.data?.[0]?.rule;

    if (ruleId) {
      const rule = await send('rule-get', { id: ruleId });

      if (rule) {
        const linkScheduleActions = rule.actions.filter(
          (a: RuleActionEntity) => a.op === 'link-schedule',
        );

        await send('rule-update', {
          ...rule,
          actions: [...linkScheduleActions, ...actions],
        });
      }
    }
  }

  return scheduleId;
}
