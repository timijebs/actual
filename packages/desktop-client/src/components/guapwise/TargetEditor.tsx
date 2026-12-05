import { useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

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
  /** Monthly: the day it's due; null means the last day. */
  day: number | null;
  /** Yearly and custom: the month and day it's due. */
  dueMonth: string;
  dueDay: number | null;
  hasDate: boolean;
  repeats: boolean;
  repeatEvery: number;
  repeatUnit: 'month' | 'year';
};

const DAYS = Array.from({ length: 31 }, (_, index) => index + 1);

function emptyDraft(month: string): Draft {
  return {
    cadence: 'monthly',
    amount: '',
    mode: 'set-aside',
    weekday: 5,
    day: null,
    dueMonth: monthUtils.addMonths(month, 11),
    dueDay: null,
    hasDate: true,
    repeats: false,
    repeatEvery: 1,
    repeatUnit: 'month',
  };
}

function draftFromTarget(
  target: GwTarget | null,
  month: string,
  toText: (cents: number) => string,
): Draft {
  const draft = emptyDraft(month);
  if (!target) return draft;
  return {
    ...draft,
    cadence: target.cadence,
    amount: toText(target.amount),
    mode: target.mode,
    weekday: target.weekday ?? draft.weekday,
    day: target.day ?? null,
    dueMonth: target.due
      ? monthUtils.monthFromDate(target.due)
      : draft.dueMonth,
    dueDay: target.due ? monthUtils.getDay(target.due) : null,
    hasDate: target.cadence !== 'custom' || target.due != null,
    repeats: target.repeat != null,
    repeatEvery: target.repeat?.every ?? 1,
    repeatUnit: target.repeat?.unit ?? 'month',
  };
}

/** A due date from a month and a day (null: the month's last day). */
function dueDate(month: string, day: number | null) {
  const last = monthUtils.lastDayOfMonth(month);
  if (day == null) return last;
  const clamped = Math.min(day, monthUtils.getDay(last));
  return `${month}-${String(clamped).padStart(2, '0')}`;
}

function targetFromDraft(draft: Draft, amount: number): GwTarget {
  switch (draft.cadence) {
    case 'weekly':
      return {
        cadence: 'weekly',
        amount,
        mode: draft.mode === 'refill' ? 'refill' : 'set-aside',
        weekday: draft.weekday,
      };
    case 'monthly':
      return {
        cadence: 'monthly',
        amount,
        mode: draft.mode === 'refill' ? 'refill' : 'set-aside',
        day: draft.day,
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
    case 'weekly':
      return t('{{amount}} every {{weekday}}', {
        amount,
        weekday: t(WEEKDAYS[target.weekday ?? 0]),
      });
    case 'monthly':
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
        return target.repeat.unit === 'year'
          ? t('{{amount}} by {{date}}, then every {{count}} year', {
              amount,
              date,
              count: target.repeat.every,
            })
          : t('{{amount}} by {{date}}, then every {{count}} month', {
              amount,
              date,
              count: target.repeat.every,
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
  target: GwTarget | null;
  onDone: () => void;
};

/** The target form: how often, how much, by when, and how to count. */
export function TargetEditor({
  categoryId,
  month,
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
  const update = (change: Partial<Draft>) =>
    setDraft(current => ({ ...current, ...change }));

  const cents = format.fromEdit(draft.amount, 0) ?? 0;
  const canSave = cents > 0 && !isSaving;
  const thisYear = Number(monthUtils.currentMonth().slice(0, 4));

  const save = async (next: GwTarget | null) => {
    setIsSaving(true);
    await saveTarget(categoryId, next);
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
        if (canSave) void save(targetFromDraft(draft, cents));
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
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
          <select
            value={draft.weekday}
            onChange={event => update({ weekday: Number(event.target.value) })}
            className={inputClass}
          >
            {WEEKDAYS.map((name, index) => (
              <option key={name} value={index}>
                {t(name)}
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
