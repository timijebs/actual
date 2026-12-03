import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import { css } from '@emotion/css';

import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { envelopeBudget } from '#spreadsheet/bindings';

import { gw } from './tokens';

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
};

/**
 * Totals behind each Auto-Assign option for a month. Refreshes whenever the
 * month's assigned, spent or ready-to-assign totals change.
 */
export function useAutoAssignPreview(month: string) {
  const toBudget = useEnvelopeSheetValue(envelopeBudget.toBudget);
  const totalBudgeted = useEnvelopeSheetValue(envelopeBudget.totalBudgeted);
  const totalSpent = useEnvelopeSheetValue(envelopeBudget.totalSpent);
  const [preview, setPreview] = useState<AutoAssignPreview | null>(null);

  useEffect(() => {
    let isCurrent = true;
    void send('guapwise/auto-assign-preview', { month }).then(result => {
      if (isCurrent) setPreview(result);
    });
    return () => {
      isCurrent = false;
    };
  }, [month, toBudget, totalBudgeted, totalSpent]);

  return preview;
}

export function runAutoAssign(month: string, option: AutoAssignOption) {
  return send('guapwise/auto-assign', { month, option });
}

type AutoAssignListProps = {
  month: string;
  preview: AutoAssignPreview | null;
  onDone?: () => void;
};

/** The Auto-Assign options, grouped like YNAB, each on its own tile. */
export function AutoAssignList({
  month,
  preview,
  onDone,
}: AutoAssignListProps) {
  const { t } = useTranslation();
  const groups: Array<Array<[AutoAssignOption, string]>> = [
    [['underfunded', t('Underfunded')]],
    [
      ['assigned-last-month', t('Assigned last month')],
      ['spent-last-month', t('Spent last month')],
      ['average-assigned', t('Average assigned')],
      ['average-spent', t('Average spent')],
    ],
    [
      ['reset-available', t('Reset available amounts')],
      ['reset-assigned', t('Reset assigned amounts')],
    ],
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
                await runAutoAssign(month, option);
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
        minHeight: 40,
        padding: '8px 14px',
        borderRadius: 10,
        border: 0,
        background: gw.tile,
        color: gw.text,
        font: 'inherit',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
        textAlign: 'left',
        '&:hover': { background: gw.tileHover },
      })}
    >
      <span>{label}</span>
      <span
        style={{
          fontWeight: 800,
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
