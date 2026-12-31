// GuapWise: what the pop-up of a scheduled payment reads from its schedule,
// and what it writes back. Only what the person changed may change.
import * as monthUtils from '@actual-app/core/shared/months';
import { getOccurrencesBetween } from '@actual-app/core/shared/schedules';
import type {
  RecurConfig,
  RecurPattern,
  RuleActionEntity,
} from '@actual-app/core/types/models';

export type RepeatKey =
  | 'never'
  | 'weekly'
  | 'every-other-week'
  | 'twice-a-month'
  | 'every-4-weeks'
  | 'monthly'
  | 'every-other-month'
  | 'every-3-months'
  | 'every-4-months'
  | 'twice-a-year'
  | 'yearly'
  | 'every-other-year'
  | 'custom';

const PRESETS: Array<{
  key: Exclude<RepeatKey, 'never' | 'custom'>;
  frequency: RecurConfig['frequency'];
  interval: number;
}> = [
  { key: 'weekly', frequency: 'weekly', interval: 1 },
  { key: 'every-other-week', frequency: 'weekly', interval: 2 },
  { key: 'twice-a-month', frequency: 'monthly', interval: 1 },
  { key: 'every-4-weeks', frequency: 'weekly', interval: 4 },
  { key: 'monthly', frequency: 'monthly', interval: 1 },
  { key: 'every-other-month', frequency: 'monthly', interval: 2 },
  { key: 'every-3-months', frequency: 'monthly', interval: 3 },
  { key: 'every-4-months', frequency: 'monthly', interval: 4 },
  { key: 'twice-a-year', frequency: 'monthly', interval: 6 },
  { key: 'yearly', frequency: 'yearly', interval: 1 },
  { key: 'every-other-year', frequency: 'yearly', interval: 2 },
];

/** The 29th, 30th or 31st, for a repeat that says so apart from its start. */
function lateDayPattern(patterns: readonly RecurPattern[]) {
  const [only] = patterns;
  return patterns.length === 1 && only.type === 'day' && only.value > 28
    ? only.value
    : null;
}

export function repeatKeyFor(dateValue: string | RecurConfig): RepeatKey {
  if (typeof dateValue === 'string') return 'never';
  const interval = dateValue.interval ?? 1;
  const patterns = dateValue.patterns ?? [];
  if (
    dateValue.frequency === 'monthly' &&
    interval === 1 &&
    patterns.length === 2 &&
    patterns.every(p => p.type === 'day')
  ) {
    return 'twice-a-month';
  }
  if (patterns.length > 0 && lateDayPattern(patterns) == null) return 'custom';
  const preset = PRESETS.find(
    p =>
      p.key !== 'twice-a-month' &&
      p.frequency === dateValue.frequency &&
      p.interval === interval,
  );
  return preset?.key ?? 'custom';
}

/** The day of the month a monthly repeat falls on, in a month that has it. */
function dayOfMonth(repeat: RecurConfig) {
  return repeat.frequency === 'monthly'
    ? (lateDayPattern(repeat.patterns ?? []) ??
        (repeat.patterns?.length ? null : monthUtils.getDay(repeat.start)))
    : null;
}

/** How many times are left, once `nextDate` is where the repeat starts. */
function occurrencesLeft(old: RecurConfig, nextDate: string) {
  if (old.endMode !== 'after_n_occurrences' || old.endOccurrences == null) {
    return old.endOccurrences;
  }
  const gone = getOccurrencesBetween(
    { op: 'is', field: 'date', value: old },
    old.start,
    nextDate,
  ).length;
  return Math.max(1, old.endOccurrences - gone);
}

/**
 * The schedule's new date rule, or null when neither the date nor the repeat
 * changed: the old one then stays exactly as it is, with the day it falls on
 * and the number of times it still has to go.
 */
export function changedDateValue({
  repeat,
  date,
  current,
  nextDate,
}: {
  repeat: RepeatKey;
  date: string;
  current: string | RecurConfig;
  /** The date the pop-up opened with. */
  nextDate: string;
}): string | RecurConfig | null {
  if (date === nextDate && repeat === repeatKeyFor(current)) return null;
  if (repeat === 'never') return date;
  const old = typeof current === 'string' ? null : current;
  const endOccurrences = old ? occurrencesLeft(old, nextDate) : undefined;
  if (repeat === 'custom' && old) {
    return { ...old, endOccurrences, start: date };
  }
  const preset = PRESETS.find(p => p.key === repeat) ?? PRESETS[4];
  const day = monthUtils.getDay(date);
  // Still on 28 February for a bill of the 31st
  const oldDay = old && date === nextDate ? dayOfMonth(old) : null;
  const patterns: RecurPattern[] =
    repeat === 'twice-a-month'
      ? [
          { type: 'day', value: day },
          { type: 'day', value: day <= 15 ? day + 15 : day - 15 },
        ]
      : preset.frequency === 'monthly' && oldDay != null && oldDay > day
        ? [{ type: 'day', value: oldDay }]
        : [];
  return {
    frequency: preset.frequency,
    interval: preset.interval,
    patterns,
    skipWeekend: old?.skipWeekend ?? false,
    weekendSolveMode: old?.weekendSolveMode ?? 'after',
    endMode: old?.endMode ?? 'never',
    endOccurrences,
    endDate: old?.endDate ?? monthUtils.currentDay(),
    start: date,
  };
}

type SetAction = Extract<RuleActionEntity, { op: 'set' }>;

/** Sets a field of the payment itself, not of one part of a split. */
function setsField(
  action: RuleActionEntity,
  field: string,
): action is SetAction {
  return (
    action.op === 'set' && action.field === field && !action.options?.splitIndex
  );
}

export function actionValue(actions: RuleActionEntity[], field: string) {
  const action = actions.find(each => setsField(each, field));
  return action && 'value' in action && typeof action.value === 'string'
    ? action.value
    : '';
}

/** The rule's actions with one field of the payment set, or cleared (''). */
export function withActionValue(
  actions: RuleActionEntity[],
  field: 'category' | 'notes',
  value: string,
): RuleActionEntity[] {
  if (value === actionValue(actions, field)) return actions;
  const kept = actions.filter(action => !setsField(action, field));
  return value ? [...kept, { op: 'set', field, value }] : kept;
}
