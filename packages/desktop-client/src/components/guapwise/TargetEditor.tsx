import { useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { nextWeeklyDate } from '@actual-app/core/shared/guapwise-targets';
import type {
  GwTarget,
  TargetMode,
} from '@actual-app/core/shared/guapwise-targets';
import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';
import type { TFunction } from 'i18next';

import { useFormat } from '#hooks/useFormat';

import { gw } from './tokens';
import { useSaveTarget } from './useTarget';
import { MonthPicker } from './ViewOptions';

type Cadence = GwTarget['cadence'];

type Draft = {
  cadence: Cadence;
  amount: string;
  mode: TargetMode;
  /** Weekly: 0 = Sunday … 6 = Saturday. */
  weekday: number;
  /** Weekly: every so many weeks. */
  weeks: number;
  /** Weekly, every 2 weeks or more: the next day it's due. */
  nextDate: string;
  /** Refill: limit what it asks for in one month. */
  hasCap: boolean;
  cap: string;
  /** Monthly: the day it's due; null means the last day. */
  day: number | null;
  /** Yearly and custom: the month and day it's due. */
  dueMonth: string;
  dueDay: number | null;
  hasDate: boolean;
  repeats: boolean;
  repeatEvery: number;
  repeatUnit: 'month' | 'year';
  /** The first month it applies; null: every month, as it always did. */
  from: string | null;
};

const DAYS = Array.from({ length: 31 }, (_, index) => index + 1);
const WEEK_CHOICES = [1, 2, 3, 4, 5, 6, 8];

/**
 * The days an every-N-weeks target could next fall on: the next `weeks`
 * days that are on `weekday`, from today. Picking one picks the weeks.
 */
function nextDays(weekday: number, weeks: number) {
  const first = nextWeeklyDate(
    { cadence: 'weekly', amount: 0, mode: 'set-aside', weekday },
    monthUtils.currentDay(),
  );
  return Array.from({ length: weeks }, (_, index) =>
    monthUtils.addDays(first, index * 7),
  );
}

function emptyDraft(month: string): Draft {
  return {
    cadence: 'monthly',
    amount: '',
    mode: 'set-aside',
    weekday: 5,
    weeks: 1,
    nextDate: nextDays(5, 1)[0],
    hasCap: false,
    cap: '',
    day: null,
    dueMonth: monthUtils.addMonths(month, 11),
    dueDay: null,
    hasDate: true,
    repeats: false,
    repeatEvery: 1,
    repeatUnit: 'month',
    // A new target starts in the month it's made in.
    from: month,
  };
}

function draftFromTarget(
  target: GwTarget | null,
  month: string,
  toText: (cents: number) => string,
): Draft {
  const draft = emptyDraft(month);
  if (!target) return draft;
  const weeks = target.cadence === 'weekly' ? (target.every ?? 1) : 1;
  const nextDate =
    weeks > 1 && target.anchor
      ? nextWeeklyDate(target, monthUtils.currentDay())
      : nextDays(target.weekday ?? draft.weekday, 1)[0];
  return {
    ...draft,
    cadence: target.cadence,
    amount: toText(target.amount),
    mode: target.mode,
    weekday:
      weeks > 1 && target.anchor
        ? monthUtils.parseDate(nextDate).getDay()
        : (target.weekday ?? draft.weekday),
    weeks,
    nextDate,
    hasCap: target.mode === 'refill' && target.cap != null,
    cap: target.cap != null ? toText(target.cap) : '',
    day: target.day ?? null,
    dueMonth: target.due
      ? monthUtils.monthFromDate(target.due)
      : draft.dueMonth,
    dueDay: target.due ? monthUtils.getDay(target.due) : null,
    hasDate: target.cadence !== 'custom' || target.due != null,
    repeats: target.repeat != null,
    repeatEvery: target.repeat?.every ?? 1,
    repeatUnit: target.repeat?.unit ?? 'month',
    from: target.from ?? null,
  };
}

/** A due date from a month and a day (null: the month's last day). */
function dueDate(month: string, day: number | null) {
  const last = monthUtils.lastDayOfMonth(month);
  if (day == null) return last;
  const clamped = Math.min(day, monthUtils.getDay(last));
  return `${month}-${String(clamped).padStart(2, '0')}`;
}

function targetFromDraft(
  draft: Draft,
  amount: number,
  cap: number | null,
): GwTarget {
  const target = targetWithoutStart(draft, amount, cap);
  return draft.from ? { ...target, from: draft.from } : target;
}

function targetWithoutStart(
  draft: Draft,
  amount: number,
  cap: number | null,
): GwTarget {
  const mode = draft.mode === 'refill' ? 'refill' : 'set-aside';
  // Only a refill can be held to a monthly limit.
  const limit =
    mode === 'refill' && draft.hasCap && cap != null && cap > 0 ? { cap } : {};
  switch (draft.cadence) {
    case 'weekly':
      return {
        cadence: 'weekly',
        amount,
        mode,
        weekday: draft.weekday,
        ...(draft.weeks > 1
          ? { every: draft.weeks, anchor: draft.nextDate }
          : {}),
        ...limit,
      };
    case 'monthly':
      return {
        cadence: 'monthly',
        amount,
        mode,
        day: draft.day,
        ...limit,
      };
    case 'yearly':
      return {
        cadence: 'yearly',
        amount,
        mode: 'set-aside',
        due: dueDate(draft.dueMonth, draft.dueDay),
      };
    default:
      return {
        cadence: 'custom',
        amount,
        mode: draft.mode,
        due: draft.hasDate ? dueDate(draft.dueMonth, draft.dueDay) : null,
        repeat:
          draft.hasDate && draft.repeats
            ? { every: Math.max(1, draft.repeatEvery), unit: draft.repeatUnit }
            : null,
      };
  }
}

function ordinal(day: number) {
  return monthUtils.format(`2026-01-${String(day).padStart(2, '0')}`, 'do');
}

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** One line saying what a target asks for, in GuapWise's words. */
export function describeTarget(
  t: TFunction,
  format: ReturnType<typeof useFormat>,
  target: GwTarget,
) {
  const amount = format(target.amount, 'financial');
  switch (target.cadence) {
    case 'weekly': {
      const weeks = target.every ?? 1;
      if (weeks > 1 && target.anchor) {
        const next = nextWeeklyDate(target, monthUtils.currentDay());
        const weekday = t(WEEKDAYS[monthUtils.parseDate(next).getDay()]);
        const date = monthUtils.format(next, 'd MMM');
        return weeks === 2
          ? t('{{amount}} every other {{weekday}}, next on {{date}}', {
              amount,
              weekday,
              date,
            })
          : t(
              '{{amount}} every {{weeks}} weeks on {{weekday}}, next on {{date}}',
              {
                amount,
                weeks,
                weekday,
                date,
              },
            );
      }
      return t('{{amount}} every {{weekday}}', {
        amount,
        weekday: t(WEEKDAYS[target.weekday ?? 0]),
      });
    }
    case 'monthly':
      // A refill held to a monthly limit: the amount is a level to reach.
      if (target.mode === 'refill' && target.cap != null) {
        return t('Up to {{amount}}, adding {{cap}} a month at most', {
          amount,
          cap: format(target.cap, 'financial'),
        });
      }
      return target.day
        ? t('{{amount}} each month, by the {{day}}', {
            amount,
            day: ordinal(target.day),
          })
        : t('{{amount}} each month', { amount });
    case 'yearly':
      return t('{{amount}} every year, by {{date}}', {
        amount,
        date: target.due ? monthUtils.format(target.due, 'd MMMM') : '',
      });
    default: {
      if (!target.due) {
        return target.mode === 'balance'
          ? t('A balance of {{amount}}', { amount })
          : t('{{amount}} each month', { amount });
      }
      const date = monthUtils.format(target.due, 'd MMM yyyy');
      if (target.mode === 'balance') {
        return t('A balance of {{amount}} by {{date}}', { amount, date });
      }
      if (target.repeat) {
        const every = target.repeat.every;
        if (target.repeat.unit === 'year') {
          return every === 1
            ? t('{{amount}} by {{date}}, then every year', { amount, date })
            : t('{{amount}} by {{date}}, then every {{every}} years', {
                amount,
                date,
                every,
              });
        }
        return every === 1
          ? t('{{amount}} by {{date}}, then every month', { amount, date })
          : t('{{amount}} by {{date}}, then every {{every}} months', {
              amount,
              date,
              every,
            });
      }
      return t('{{amount}} by {{date}}', { amount, date });
    }
  }
}

/** How a target treats money already in the category. */
export function describeTargetMode(t: TFunction, target: GwTarget) {
  switch (target.mode) {
    case 'refill':
      return t('Tops up to the amount, counting what is already there');
    case 'balance':
      return t('Builds up a balance and keeps it');
    default:
      return t('Adds the full amount each time');
  }
}

type TargetEditorProps = {
  categoryId: string;
  month: string;
  /** All the category's targets over time. */
  targets: GwTarget[];
  /** The one being edited; null for a new one. */
  target: GwTarget | null;
  onDone: () => void;
};

/** The months "Starts in" offers: two years back to three years ahead. */
function startMonths(month: string, from: string | null) {
  const current = monthUtils.currentMonth();
  const first = [current, month, from ?? current].sort()[0];
  const last = [current, month, from ?? current].sort()[2];
  return monthUtils.rangeInclusive(
    monthUtils.subMonths(first, 24),
    monthUtils.addMonths(last, 36),
  );
}

/** The target form: how often, how much, by when, and how to count. */
export function TargetEditor({
  categoryId,
  month,
  targets,
  target,
  onDone,
}: TargetEditorProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const saveTarget = useSaveTarget();
  const [draft, setDraft] = useState<Draft>(() =>
    draftFromTarget(target, month, cents => format.forEdit(cents)),
  );
  const [isSaving, setIsSaving] = useState(false);
  // Editing a target in a later month than it starts: change it for every
  // month, or only from this month on (earlier months keep it as it was).
  const canChangeFromMonth = target != null && (target.from ?? '') < month;
  const [scope, setScope] = useState<'all' | 'from-month'>('all');
  const isFromMonth = canChangeFromMonth && scope === 'from-month';
  const update = (change: Partial<Draft>) =>
    setDraft(current => ({ ...current, ...change }));

  const cents = format.fromEdit(draft.amount, 0) ?? 0;
  const capCents = format.fromEdit(draft.cap, 0) ?? 0;
  const usesCap =
    draft.mode === 'refill' &&
    draft.hasCap &&
    (draft.cadence === 'weekly' || draft.cadence === 'monthly');
  const canSave = cents > 0 && (!usesCap || capCents > 0) && !isSaving;
  const thisYear = Number(monthUtils.currentMonth().slice(0, 4));

  const save = async (next: GwTarget | null) => {
    setIsSaving(true);
    if (isFromMonth && next) {
      // A new target from this month on; the old one keeps earlier months.
      await saveTarget(categoryId, targets, null, { ...next, from: month });
    } else {
      await saveTarget(categoryId, targets, target, next);
    }
    setIsSaving(false);
    onDone();
  };

  const cadences: Array<[Cadence, string]> = [
    ['weekly', t('Weekly')],
    ['monthly', t('Monthly')],
    ['yearly', t('Yearly')],
    ['custom', t('Custom')],
  ];

  const daySelect = (
    value: number | null,
    onChange: (day: number | null) => void,
  ) => (
    <select
      value={value ?? 'last'}
      onChange={event =>
        onChange(
          event.target.value === 'last' ? null : Number(event.target.value),
        )
      }
      className={inputClass}
    >
      {DAYS.map(day => (
        <option key={day} value={day}>
          {t('The {{day}}', { day: ordinal(day) })}
        </option>
      ))}
      <option value="last">
        <Trans>The last day</Trans>
      </option>
    </select>
  );

  return (
    <form
      onSubmit={event => {
        event.preventDefault();
        if (canSave) {
          void save(targetFromDraft(draft, cents, usesCap ? capCents : null));
        }
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      {canChangeFromMonth && (
        <div
          role="radiogroup"
          aria-label={t('Which months')}
          style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
        >
          {(
            [
              ['all', t('Change it for every month')],
              [
                'from-month',
                t('Change it from {{month}} on', {
                  month: monthUtils.format(month, 'MMMM yyyy'),
                }),
              ],
            ] as const
          ).map(([value, label]) => (
            <label
              key={value}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name="gw-target-scope"
                checked={scope === value}
                onChange={() => setScope(value)}
                style={{ accentColor: gw.gold }}
              />
              {label}
            </label>
          ))}
          {isFromMonth && (
            <span style={{ fontSize: 12, color: gw.muted }}>
              <Trans>Earlier months keep the target they have now.</Trans>
            </span>
          )}
        </div>
      )}
      <div
        role="radiogroup"
        aria-label={t('How often')}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          padding: 3,
          gap: 3,
          borderRadius: 10,
          background: gw.page,
        }}
      >
        {cadences.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={draft.cadence === value}
            onClick={() =>
              update({
                cadence: value,
                // Yearly always adds the full amount by its date.
                mode:
                  value === 'yearly'
                    ? 'set-aside'
                    : value !== 'custom' && draft.mode === 'balance'
                      ? 'set-aside'
                      : draft.mode,
                hasDate: value === 'custom' ? draft.hasDate : true,
              })
            }
            className={css({
              minHeight: 32,
              border: 0,
              borderRadius: 8,
              background:
                draft.cadence === value ? gw.surfaceRaised : 'transparent',
              color: draft.cadence === value ? gw.text : gw.muted,
              font: 'inherit',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            })}
          >
            {label}
          </button>
        ))}
      </div>

      <Field label={t('I need')}>
        <input
          inputMode="decimal"
          value={draft.amount}
          placeholder="0.00"
          onChange={event => update({ amount: event.target.value })}
          className={inputClass}
        />
      </Field>

      {draft.cadence === 'weekly' && (
        <Field label={t('Every')}>
          <div style={{ display: 'flex', gap: 8 }}>
            <select
              aria-label={t('How many weeks apart')}
              value={draft.weeks}
              onChange={event => {
                const weeks = Number(event.target.value);
                // Keep the next day if it's still one of the choices.
                const choices = nextDays(draft.weekday, weeks);
                update({
                  weeks,
                  nextDate: choices.includes(draft.nextDate)
                    ? draft.nextDate
                    : choices[0],
                });
              }}
              className={inputClass}
            >
              {WEEK_CHOICES.map(weeks => (
                <option key={weeks} value={weeks}>
                  {weeks === 1 ? t('Week') : t('{{weeks}} weeks', { weeks })}
                </option>
              ))}
            </select>
            <select
              aria-label={t('Day of the week')}
              value={draft.weekday}
              onChange={event => {
                const weekday = Number(event.target.value);
                update({ weekday, nextDate: nextDays(weekday, 1)[0] });
              }}
              className={inputClass}
            >
              {WEEKDAYS.map((name, index) => (
                <option key={name} value={index}>
                  {t('on {{weekday}}', { weekday: t(name) })}
                </option>
              ))}
            </select>
          </div>
        </Field>
      )}

      {draft.cadence === 'weekly' && draft.weeks > 1 && (
        <Field label={t('Next one on')}>
          <select
            value={draft.nextDate}
            onChange={event => update({ nextDate: event.target.value })}
            className={inputClass}
          >
            {nextDays(draft.weekday, draft.weeks).map(date => (
              <option key={date} value={date}>
                {monthUtils.format(date, 'EEEE d MMMM')}
              </option>
            ))}
          </select>
        </Field>
      )}

      {draft.cadence === 'monthly' && (
        <Field label={t('Due on')}>
          {daySelect(draft.day, day => update({ day }))}
        </Field>
      )}

      {draft.cadence === 'yearly' && (
        <Field label={t('Due on')}>
          <div style={{ display: 'flex', gap: 8 }}>
            <select
              aria-label={t('Month')}
              value={draft.dueMonth.slice(5, 7)}
              onChange={event =>
                update({ dueMonth: `${thisYear}-${event.target.value}` })
              }
              className={inputClass}
            >
              {Array.from({ length: 12 }, (_, index) => {
                const value = String(index + 1).padStart(2, '0');
                return (
                  <option key={value} value={value}>
                    {monthUtils.format(`${thisYear}-${value}`, 'MMMM')}
                  </option>
                );
              })}
            </select>
            {daySelect(draft.dueDay, dueDay => update({ dueDay }))}
          </div>
        </Field>
      )}

      {(draft.cadence === 'weekly' || draft.cadence === 'monthly') && (
        <Field label={t('When a new month starts')}>
          <select
            value={draft.mode}
            onChange={event =>
              update({
                mode: event.target.value === 'refill' ? 'refill' : 'set-aside',
              })
            }
            className={inputClass}
          >
            <option value="set-aside">
              <Trans>Add the full amount again</Trans>
            </option>
            <option value="refill">
              <Trans>Top it back up to the amount</Trans>
            </option>
          </select>
        </Field>
      )}

      {(draft.cadence === 'weekly' || draft.cadence === 'monthly') &&
        draft.mode === 'refill' && (
          <label style={checkRow}>
            <input
              type="checkbox"
              checked={draft.hasCap}
              onChange={event => update({ hasCap: event.target.checked })}
            />
            <Trans>No more than</Trans>
            <input
              inputMode="decimal"
              aria-label={t('Most to put in a month')}
              value={draft.cap}
              placeholder="0.00"
              disabled={!draft.hasCap}
              onChange={event => update({ cap: event.target.value })}
              className={inputClass}
              style={{ width: 110 }}
            />
            <Trans>a month</Trans>
          </label>
        )}

      {draft.cadence === 'custom' && (
        <>
          <Field label={t('I want to')}>
            <select
              value={draft.mode}
              onChange={event =>
                update({
                  mode:
                    event.target.value === 'refill'
                      ? 'refill'
                      : event.target.value === 'balance'
                        ? 'balance'
                        : 'set-aside',
                })
              }
              className={inputClass}
            >
              <option value="set-aside">
                <Trans>Put the full amount aside</Trans>
              </option>
              <option value="refill">
                <Trans>Top up to the amount</Trans>
              </option>
              <option value="balance">
                <Trans>Build up the amount and keep it</Trans>
              </option>
            </select>
          </Field>
          <label style={checkRow}>
            <input
              type="checkbox"
              checked={draft.hasDate}
              onChange={event => update({ hasDate: event.target.checked })}
            />
            <Trans>By a date</Trans>
          </label>
          {draft.hasDate && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <MonthPicker
                month={draft.dueMonth}
                keepAhead
                fromYear={thisYear - 1}
                toYear={thisYear + 40}
                onChange={dueMonth => update({ dueMonth })}
              />
              <span style={{ width: 130 }}>
                {daySelect(draft.dueDay, dueDay => update({ dueDay }))}
              </span>
            </div>
          )}
          {draft.hasDate && (
            <label style={checkRow}>
              <input
                type="checkbox"
                checked={draft.repeats}
                onChange={event => update({ repeats: event.target.checked })}
              />
              <Trans>Repeat every</Trans>
              <input
                type="number"
                min={1}
                value={draft.repeatEvery}
                disabled={!draft.repeats}
                onChange={event =>
                  update({ repeatEvery: Number(event.target.value) || 1 })
                }
                className={inputClass}
                style={{ width: 56 }}
              />
              <select
                aria-label={t('Months or years')}
                value={draft.repeatUnit}
                disabled={!draft.repeats}
                onChange={event =>
                  update({
                    repeatUnit:
                      event.target.value === 'year' ? 'year' : 'month',
                  })
                }
                className={inputClass}
                style={{ width: 100 }}
              >
                <option value="month">{t('months')}</option>
                <option value="year">{t('years')}</option>
              </select>
            </label>
          )}
        </>
      )}

      {!isFromMonth && (
        <Field label={t('Starts in')}>
          <select
            aria-label={t('Starts in')}
            value={draft.from ?? ''}
            onChange={event => update({ from: event.target.value || null })}
            className={inputClass}
          >
            <option value="">{t('Every month (no start)')}</option>
            {startMonths(month, draft.from).map(each => (
              <option key={each} value={each}>
                {monthUtils.format(each, 'MMMM yyyy')}
              </option>
            ))}
          </select>
          <span style={{ fontSize: 12, color: gw.muted }}>
            <Trans>Months before this have no target.</Trans>
          </span>
        </Field>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <EditorButton isPrimary isDisabled={!canSave} type="submit">
          <Trans>Save target</Trans>
        </EditorButton>
        <EditorButton onPress={onDone}>
          <Trans>Cancel</Trans>
        </EditorButton>
      </div>
      {target && (
        <div style={{ fontSize: 13 }}>
          <LinkButton tone="danger" onPress={() => void save(null)}>
            <Trans>Delete target</Trans>
          </LinkButton>
        </div>
      )}
    </form>
  );
}

export const inputClass = css({
  boxSizing: 'border-box',
  width: '100%',
  minHeight: 38,
  padding: '0 10px',
  borderRadius: 8,
  border: `1px solid ${gw.line}`,
  background: gw.surfaceRaised,
  color: gw.text,
  font: 'inherit',
  fontSize: 14,
  colorScheme: 'dark',
  '&:focus': { outline: 'none', borderColor: gw.gold },
  '&:disabled': { opacity: 0.5 },
});

const checkRow = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 14,
  color: gw.text,
  // Ticked boxes in GuapWise's gold, not the browser's blue.
  accentColor: gw.gold,
} as const;

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        fontSize: 13,
        fontWeight: 600,
        color: gw.muted,
      }}
    >
      {label}
      {children}
    </label>
  );
}

export function EditorButton({
  children,
  isPrimary,
  isDisabled,
  type = 'button',
  onPress,
}: {
  children: ReactNode;
  isPrimary?: boolean;
  isDisabled?: boolean;
  type?: 'button' | 'submit';
  onPress?: () => void;
}) {
  return (
    <button
      // oxlint-disable-next-line react/button-has-type -- the type is a prop
      type={type}
      disabled={isDisabled}
      onClick={onPress}
      className={css({
        flex: 1,
        minHeight: 40,
        borderRadius: 10,
        border: 0,
        background: isPrimary ? gw.gold : gw.tile,
        color: isPrimary ? gw.onGold : gw.text,
        font: 'inherit',
        fontSize: 14,
        fontWeight: 700,
        cursor: 'pointer',
        '&:hover:not(:disabled)': {
          background: isPrimary ? gw.goldHover : gw.tileHover,
        },
        '&:disabled': { opacity: 0.5, cursor: 'default' },
      })}
    >
      {children}
    </button>
  );
}

function LinkButton({
  children,
  tone,
  onPress,
}: {
  children: ReactNode;
  tone?: 'danger';
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={css({
        padding: 0,
        border: 0,
        background: 'transparent',
        color: tone === 'danger' ? gw.red : gw.lilac,
        font: 'inherit',
        fontWeight: 600,
        cursor: 'pointer',
        '&:hover': { textDecoration: 'underline' },
      })}
    >
      {children}
    </button>
  );
}
