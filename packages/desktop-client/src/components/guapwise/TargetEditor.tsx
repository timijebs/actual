import { useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import type { Template } from '@actual-app/core/types/models/templates';
import { css } from '@emotion/css';

import { useFormat } from '#hooks/useFormat';

import { gw } from './tokens';

export type TargetDraft = {
  cadence: 'weekly' | 'monthly' | 'yearly' | 'custom';
  amount: string;
  /** Monthly: add the amount every month, or top the category up to it. */
  monthlyMode: 'set-aside' | 'refill';
  /** Weekly: 0 = Sunday … 6 = Saturday. */
  weekday: number;
  /** Yearly and custom: the month it's due, as YYYY-MM. */
  due: string;
  /** Custom: with no date it's simply a balance to reach. */
  hasDate: boolean;
  repeatEvery: number;
  repeats: boolean;
};

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function emptyDraft(month: string): TargetDraft {
  return {
    cadence: 'monthly',
    amount: '',
    monthlyMode: 'set-aside',
    weekday: 5,
    due: monthUtils.addMonths(month, 11),
    hasDate: true,
    repeatEvery: 1,
    repeats: false,
  };
}

/**
 * Reads back one of the shapes this editor writes. Anything else was made in
 * the advanced editor, and is left to it.
 */
export function draftFromTemplates(
  templates: Template[],
  month: string,
  formatAmount: (units: number) => string,
): TargetDraft | null {
  const draft = emptyDraft(month);
  if (templates.length === 0) return draft;
  if (templates.length > 1) return null;
  const [template] = templates;
  switch (template.type) {
    case 'simple':
      if (template.monthly != null) {
        return {
          ...draft,
          amount: formatAmount(template.monthly),
          monthlyMode: 'set-aside',
        };
      }
      if (template.limit?.period === 'monthly') {
        return {
          ...draft,
          amount: formatAmount(template.limit.amount),
          monthlyMode: 'refill',
        };
      }
      return null;
    case 'periodic':
      if (template.period.period !== 'week' || template.period.amount !== 1) {
        return null;
      }
      return {
        ...draft,
        cadence: 'weekly',
        amount: formatAmount(template.amount),
        weekday: template.starting
          ? monthUtils.parseDate(template.starting).getDay()
          : draft.weekday,
      };
    case 'by':
      if (template.annual && (template.repeat ?? 1) === 1) {
        return {
          ...draft,
          cadence: 'yearly',
          amount: formatAmount(template.amount),
          due: template.month,
        };
      }
      return {
        ...draft,
        cadence: 'custom',
        amount: formatAmount(template.amount),
        due: template.month,
        hasDate: true,
        repeats: template.repeat != null && !template.annual,
        repeatEvery: template.repeat ?? 1,
      };
    case 'goal':
      return {
        ...draft,
        cadence: 'custom',
        amount: formatAmount(template.amount),
        hasDate: false,
      };
    default:
      return null;
  }
}

/** The first `weekday` on or after the start of `month`, as YYYY-MM-DD. */
function firstWeekday(month: string, weekday: number) {
  let date = monthUtils.firstDayOfMonth(month);
  for (let i = 0; i < 7; i++) {
    if (monthUtils.parseDate(date).getDay() === weekday) return date;
    date = monthUtils.addDays(date, 1);
  }
  return date;
}

export function templatesFromDraft(
  draft: TargetDraft,
  amount: number,
  month: string,
): Template[] {
  const base = { directive: 'template', priority: 0 } as const;
  switch (draft.cadence) {
    case 'weekly':
      return [
        {
          ...base,
          type: 'periodic',
          amount,
          period: { period: 'week', amount: 1 },
          starting: firstWeekday(month, draft.weekday),
        },
      ];
    case 'monthly':
      return draft.monthlyMode === 'set-aside'
        ? [{ ...base, type: 'simple', monthly: amount }]
        : [
            {
              ...base,
              type: 'simple',
              limit: { amount, hold: false, period: 'monthly' },
            },
          ];
    case 'yearly':
      return [
        {
          ...base,
          type: 'by',
          amount,
          month: draft.due,
          annual: true,
          repeat: 1,
        },
      ];
    case 'custom':
      if (!draft.hasDate) {
        return [{ type: 'goal', directive: 'goal', amount }];
      }
      return [
        {
          ...base,
          type: 'by',
          amount,
          month: draft.due,
          ...(draft.repeats ? { repeat: Math.max(1, draft.repeatEvery) } : {}),
        },
      ];
    default:
      return [];
  }
}

type TargetEditorProps = {
  categoryId: string;
  month: string;
  templates: Template[];
  onDone: () => void;
  onOpenAdvanced: () => void;
};

/** YNAB-style target form: pick how often, how much, and when. */
export function TargetEditor({
  categoryId,
  month,
  templates,
  onDone,
  onOpenAdvanced,
}: TargetEditorProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const toText = (units: number) =>
    format.forEdit(Math.round(units * 10 ** format.currency.decimalPlaces));
  const initial = draftFromTemplates(templates, month, toText);
  const [draft, setDraft] = useState<TargetDraft>(initial ?? emptyDraft(month));
  const [isSaving, setIsSaving] = useState(false);
  const update = (change: Partial<TargetDraft>) =>
    setDraft(current => ({ ...current, ...change }));

  const cents = format.fromEdit(draft.amount, 0) ?? 0;
  const amount = cents / 10 ** format.currency.decimalPlaces;
  const canSave = amount > 0 && !isSaving;

  const save = async (next: Template[]) => {
    setIsSaving(true);
    await send('budget/set-category-automations', {
      categoriesWithTemplates: [{ id: categoryId, templates: next }],
      source: 'ui',
      month,
    });
    setIsSaving(false);
    onDone();
  };

  const cadences: Array<[TargetDraft['cadence'], string]> = [
    ['weekly', t('Weekly')],
    ['monthly', t('Monthly')],
    ['yearly', t('Yearly')],
    ['custom', t('Custom')],
  ];

  return (
    <form
      onSubmit={event => {
        event.preventDefault();
        if (canSave) void save(templatesFromDraft(draft, amount, month));
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      {initial == null && (
        <p style={{ margin: 0, fontSize: 13, color: gw.gold }}>
          <Trans>
            This target was set up in the advanced editor. Saving here replaces
            it.
          </Trans>
        </p>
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
            onClick={() => update({ cadence: value })}
            className={css({
              minHeight: 32,
              border: 0,
              borderRadius: 8,
              background:
                draft.cadence === value ? gw.surfaceRaised : 'transparent',
              color: draft.cadence === value ? gw.text : gw.muted,
              font: 'inherit',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
            })}
          >
            {label}
          </button>
        ))}
      </div>

      <Field
        label={
          draft.cadence === 'custom' && !draft.hasDate
            ? t('Have a balance of')
            : t('I need')
        }
      >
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
            {WEEKDAY_NAMES.map((name, index) => (
              <option key={name} value={index}>
                {t(name)}
              </option>
            ))}
          </select>
        </Field>
      )}

      {draft.cadence === 'monthly' && (
        <Field label={t('Next month I want to')}>
          <select
            value={draft.monthlyMode}
            onChange={event =>
              update({
                monthlyMode:
                  event.target.value === 'refill' ? 'refill' : 'set-aside',
              })
            }
            className={inputClass}
          >
            <option value="set-aside">
              <Trans>Set aside another</Trans>
            </option>
            <option value="refill">
              <Trans>Refill up to</Trans>
            </option>
          </select>
        </Field>
      )}

      {draft.cadence === 'custom' && (
        <label style={checkRow}>
          <input
            type="checkbox"
            checked={draft.hasDate}
            onChange={event => update({ hasDate: event.target.checked })}
          />
          <Trans>By a date</Trans>
        </label>
      )}

      {(draft.cadence === 'yearly' ||
        (draft.cadence === 'custom' && draft.hasDate)) && (
        <Field label={t('By')}>
          <input
            type="month"
            value={draft.due}
            min={month}
            onChange={event =>
              event.target.value && update({ due: event.target.value })
            }
            className={inputClass}
          />
        </Field>
      )}

      {draft.cadence === 'custom' && draft.hasDate && (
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
            style={{ width: 64 }}
          />
          <Trans>months</Trans>
        </label>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <EditorButton isPrimary isDisabled={!canSave} type="submit">
          <Trans>Save target</Trans>
        </EditorButton>
        <EditorButton onPress={onDone}>
          <Trans>Cancel</Trans>
        </EditorButton>
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 13,
        }}
      >
        {templates.length > 0 ? (
          <LinkButton tone="danger" onPress={() => void save([])}>
            <Trans>Delete target</Trans>
          </LinkButton>
        ) : (
          <span />
        )}
        <LinkButton onPress={onOpenAdvanced}>
          <Trans>Advanced editor</Trans>
        </LinkButton>
      </div>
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
        fontWeight: 700,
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
        fontWeight: 800,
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
        fontWeight: 700,
        cursor: 'pointer',
        '&:hover': { textDecoration: 'underline' },
      })}
    >
      {children}
    </button>
  );
}
