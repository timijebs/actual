import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import { q } from '@actual-app/core/shared/query';
import { css } from '@emotion/css';

import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { useQuery } from '#hooks/useQuery';
import { envelopeBudget } from '#spreadsheet/bindings';

import { gw } from './tokens';
import { useSnoozed } from './useSnoozed';
import { useTargetsVersion } from './useTarget';

export type AutoAssignOption =
  | 'underfunded'
  | 'assigned-last-month'
  | 'spent-last-month'
  | 'average-assigned'
  | 'average-spent'
  | 'reset-available'
  | 'reset-assigned';

export type AutoAssignPreview = Record<AutoAssignOption, number> & {
  targets: number;
  /** Scheduled bills in the month, in categories with no target. */
  bills: number;
  assigned: number;
  activity: number;
  available: number;
  leftover: number;
};

/**
 * Totals behind each Auto-Assign option for a month, for the selected
 * categories or all of them. Refreshes whenever the month's assigned, spent
 * or ready-to-assign totals change, or a scheduled transaction does.
 */
export function useAutoAssignPreview(
  month: string,
  categoryIds: string[],
  /** Quick fill for several months at once: their totals added up. */
  months: string[] = [month],
) {
  const toBudget = useEnvelopeSheetValue(envelopeBudget.toBudget);
  const totalBudgeted = useEnvelopeSheetValue(envelopeBudget.totalBudgeted);
  const totalSpent = useEnvelopeSheetValue(envelopeBudget.totalSpent);
  const { ids: snoozedIds } = useSnoozed(month);
  const snoozedKey = snoozedIds.join(',');
  const targetsVersion = useTargetsVersion();
  // Scheduled bills count for categories without a target.
  const { data: schedules } = useQuery<{
    id: string;
    next_date: string;
    _amount: unknown;
  }>(
    () =>
      q('schedules')
        .filter({ completed: false })
        .select(['id', 'next_date', '_amount']),
    [],
  );
  const schedulesKey = (schedules ?? [])
    .map(each => `${each.id}:${each.next_date}:${JSON.stringify(each._amount)}`)
    .join('|');
  const [preview, setPreview] = useState<AutoAssignPreview | null>(null);
  const selectionKey = categoryIds.join(',');
  const monthsKey = months.join(',');

  useEffect(() => {
    let isCurrent = true;
    const ids = selectionKey ? selectionKey.split(',') : undefined;
    void Promise.all(
      monthsKey.split(',').map(each =>
        send('guapwise/auto-assign-preview', {
          month: each,
          categoryIds: ids,
        }),
      ),
    ).then(results => {
      if (isCurrent) setPreview(addPreviews(results));
    });
    return () => {
      isCurrent = false;
    };
  }, [
    monthsKey,
    schedulesKey,
    selectionKey,
    snoozedKey,
    targetsVersion,
    toBudget,
    totalBudgeted,
    totalSpent,
  ]);

  return preview;
}

function addPreviews(results: AutoAssignPreview[]): AutoAssignPreview {
  const [first, ...rest] = results;
  const total = { ...first };
  for (const result of rest) {
    for (const key of Object.keys(total) as Array<keyof AutoAssignPreview>) {
      total[key] += result[key];
    }
  }
  return total;
}

export function runAutoAssign(
  month: string,
  option: AutoAssignOption,
  categoryIds: string[],
) {
  return send('guapwise/auto-assign', {
    month,
    option,
    categoryIds: categoryIds.length > 0 ? categoryIds : undefined,
  });
}

/** What Quick fill can go by; the last two options only clear amounts. */
const FILL_OPTIONS = [
  'underfunded',
  'assigned-last-month',
  'spent-last-month',
  'average-assigned',
  'average-spent',
] as const satisfies readonly AutoAssignOption[];

/** A new budget: no targets and no earlier month, so nothing to fill from. */
export function hasNothingToFillFrom(preview: AutoAssignPreview | null) {
  return (
    preview !== null &&
    preview.targets === 0 &&
    FILL_OPTIONS.every(option => preview[option] === 0)
  );
}

type AutoAssignListProps = {
  month: string;
  /** Several months to fill at once, oldest first. */
  months?: string[];
  preview: AutoAssignPreview | null;
  selected: string[];
  onDone?: () => void;
};

/** The Auto-Assign options, grouped like YNAB, each on its own tile. */
export function AutoAssignList({
  month,
  months = [month],
  preview,
  selected,
  onDone,
}: AutoAssignListProps) {
  const { t } = useTranslation();
  const groups: Array<Array<[AutoAssignOption, string]>> = [
    [['underfunded', t('Fund targets')]],
    [
      ['assigned-last-month', t('Same as last month')],
      ['spent-last-month', t("Last month's spending")],
      ['average-assigned', t('Usual amount assigned')],
      ['average-spent', t('Usual spending')],
    ],
    [
      ['reset-available', t('Clear available amounts')],
      ['reset-assigned', t('Clear assigned amounts')],
    ],
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {selected.length === 0 && hasNothingToFillFrom(preview) && (
        <p
          style={{
            margin: 0,
            color: gw.muted,
            fontSize: 13,
            lineHeight: 1.45,
          }}
        >
          <Trans>
            Nothing to fill from yet. Quick fill uses your targets and earlier
            months. For now, type an amount in the Assigned column.
          </Trans>
        </p>
      )}
      {groups.map((group, index) => (
        <div
          key={index}
          style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
        >
          {group.map(([option, label]) => (
            <AutoAssignButton
              key={option}
              label={label}
              amount={preview?.[option] ?? null}
              onPress={async () => {
                // Oldest first: a later month builds on the earlier one.
                for (const month of months) {
                  await runAutoAssign(month, option, selected);
                }
                onDone?.();
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

type AutoAssignButtonProps = {
  label: string;
  amount: number | null;
  onPress: () => void;
};

function AutoAssignButton({ label, amount, onPress }: AutoAssignButtonProps) {
  const format = useFormat();
  return (
    <button
      type="button"
      onClick={onPress}
      className={css({
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 12,
        width: '100%',
        minHeight: 34,
        padding: '6px 12px',
        borderRadius: 10,
        border: 0,
        background: gw.quickTile,
        color: gw.lilac,
        font: 'inherit',
        fontSize: 14,
        fontWeight: 400,
        cursor: 'pointer',
        textAlign: 'left',
        '&:hover': { background: gw.quickTileHover },
      })}
    >
      <span>{label}</span>
      <span
        style={{
          fontWeight: 500,
          fontVariantNumeric: 'tabular-nums',
          color: gw.lilac,
        }}
      >
        <PrivacyFilter>
          {amount == null ? '…' : format(amount, 'financial')}
        </PrivacyFilter>
      </span>
    </button>
  );
}
