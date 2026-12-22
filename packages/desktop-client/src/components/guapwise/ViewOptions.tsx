import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';

import { useSyncedPref } from '#hooks/useSyncedPref';

import { GwPopover } from './GwPopover';
import { ChevronDownIcon } from './PlanTable';
import { EditorButton } from './TargetEditor';
import { gw } from './tokens';

/** A span of whole months, as first and last day ("2026-12-01"). */
export type ViewRange = { from: string; to: string };

export type ViewSettings = {
  /** null shows every date. */
  range: ViewRange | null;
  showReconciled: boolean;
  showRunningBalance: boolean;
};

type ViewOptionsProps = ViewSettings & {
  /** The running balance needs an account on its own, unsorted. */
  canShowRunningBalance: boolean;
  /** An investment account, whose Market change rows can be hidden. */
  marketAccountId?: string;
  onApply: (settings: ViewSettings) => void;
};

type Preset = { label: string; range: ViewRange | null };

function monthRange(fromMonth: string, toMonth: string): ViewRange {
  return {
    from: monthUtils.firstDayOfMonth(fromMonth),
    to: monthUtils.lastDayOfMonth(toMonth),
  };
}

/**
 * The register's view settings in one place: which dates to show, and
 * whether reconciled transactions and the running balance appear.
 */
export function ViewOptions(props: ViewOptionsProps) {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(true)}
        className={css({
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          minHeight: 30,
          padding: '0 10px',
          borderRadius: 8,
          border: 0,
          background: props.range ? gw.goldSoft : 'transparent',
          color: props.range ? gw.gold : gw.lilac,
          font: 'inherit',
          fontSize: 14,
          fontWeight: 500,
          cursor: 'pointer',
          '&:hover': { background: gw.tile },
        })}
      >
        {props.range ? describeRange(props.range) : <Trans>View</Trans>}
        <ChevronDownIcon />
      </button>
      <GwPopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom end"
        width={500}
        style={{ padding: 16 }}
      >
        {/* Mounted while open, so it starts from what's on screen. */}
        {isOpen && (
          <ViewForm
            {...props}
            onApply={settings => {
              props.onApply(settings);
              setIsOpen(false);
            }}
            onCancel={() => setIsOpen(false)}
          />
        )}
      </GwPopover>
    </>
  );

  function describeRange({ from, to }: ViewRange) {
    const first = monthUtils.monthFromDate(from);
    const last = monthUtils.monthFromDate(to);
    return first === last
      ? monthUtils.format(first, 'MMM yyyy')
      : t('{{from}} – {{to}}', {
          from: monthUtils.format(first, 'MMM yyyy'),
          to: monthUtils.format(last, 'MMM yyyy'),
        });
  }
}

function ViewForm({
  range,
  showReconciled,
  showRunningBalance,
  canShowRunningBalance,
  marketAccountId,
  onApply,
  onCancel,
}: ViewOptionsProps & { onCancel: () => void }) {
  const { t } = useTranslation();
  const [hideMarket, setHideMarket] = useSyncedPref(
    `guapwise-hide-market-${marketAccountId ?? ''}`,
  );
  const [showMarket, setShowMarket] = useState(hideMarket !== 'true');
  const current = monthUtils.currentMonth();
  const [draft, setDraft] = useState<ViewSettings>({
    range,
    showReconciled,
    showRunningBalance,
  });

  const presets: Preset[] = [
    { label: t('This month'), range: monthRange(current, current) },
    {
      label: t('Last month'),
      range: monthRange(
        monthUtils.subMonths(current, 1),
        monthUtils.subMonths(current, 1),
      ),
    },
    {
      label: t('Last 3 months'),
      range: monthRange(monthUtils.subMonths(current, 2), current),
    },
    {
      label: t('This year'),
      range: monthRange(`${current.slice(0, 4)}-01`, current),
    },
    {
      label: t('Last year'),
      range: (() => {
        const year = Number(current.slice(0, 4)) - 1;
        return monthRange(`${year}-01`, `${year}-12`);
      })(),
    },
    { label: t('All dates'), range: null },
  ];

  // "All dates" still fills the month pickers, with a ten-year span.
  const shown =
    draft.range ?? monthRange(monthUtils.subMonths(current, 120), current);
  const fromMonth = monthUtils.monthFromDate(shown.from);
  const toMonth = monthUtils.monthFromDate(shown.to);
  const setMonths = (from: string, to: string) =>
    setDraft({
      ...draft,
      range: from <= to ? monthRange(from, to) : monthRange(to, from),
    });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
        <Trans>What to show</Trans>
      </h3>
      <div
        role="group"
        aria-label={t('Dates')}
        style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}
      >
        {presets.map(preset => {
          const isActive =
            JSON.stringify(preset.range) === JSON.stringify(draft.range);
          return (
            <button
              key={preset.label}
              type="button"
              aria-pressed={isActive}
              onClick={() => setDraft({ ...draft, range: preset.range })}
              className={css({
                minHeight: 28,
                padding: '3px 12px',
                borderRadius: 999,
                border: `1px solid ${isActive ? gw.gold : gw.line}`,
                background: isActive ? gw.gold : gw.surfaceRaised,
                color: isActive ? gw.onGold : gw.text,
                font: 'inherit',
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
              })}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
          fontSize: 14,
        }}
      >
        <MonthPicker
          label={t('From')}
          month={fromMonth}
          onChange={month => setMonths(month, toMonth)}
        />
        <MonthPicker
          label={t('To')}
          month={toMonth}
          onChange={month => setMonths(fromMonth, month)}
        />
      </div>
      <div style={{ height: 1, background: gw.line }} />
      <Check
        isChecked={draft.showReconciled}
        onChange={value => setDraft({ ...draft, showReconciled: value })}
      >
        <Trans>Show reconciled transactions</Trans>
      </Check>
      <Check
        isChecked={draft.showRunningBalance}
        isDisabled={!canShowRunningBalance}
        onChange={value => setDraft({ ...draft, showRunningBalance: value })}
      >
        <Trans>Show running balance</Trans>
      </Check>
      {marketAccountId && (
        <Check isChecked={showMarket} onChange={setShowMarket}>
          <Trans>Show Market change rows</Trans>
        </Check>
      )}
      {draft.showRunningBalance && draft.range && (
        <span style={{ fontSize: 13, color: gw.muted, marginTop: -6 }}>
          <Trans>
            The running balance is worked out over all dates, so it shows when
            "All dates" is picked.
          </Trans>
        </span>
      )}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <EditorButton onPress={onCancel}>
          <Trans>Cancel</Trans>
        </EditorButton>
        <EditorButton
          isPrimary
          onPress={() => {
            if (marketAccountId && showMarket !== (hideMarket !== 'true')) {
              setHideMarket(showMarket ? '' : 'true');
            }
            onApply(draft);
          }}
        >
          <Trans>Apply</Trans>
        </EditorButton>
      </div>
    </div>
  );
}

const selectClass = css({
  height: 32,
  padding: '0 8px',
  borderRadius: 8,
  border: `1px solid ${gw.line}`,
  background: gw.surfaceRaised,
  color: gw.text,
  font: 'inherit',
  fontSize: 14,
  colorScheme: 'dark',
  cursor: 'pointer',
  '&:focus': { outline: 'none', borderColor: gw.gold },
});

export function MonthPicker({
  label,
  month,
  onChange,
  fromYear,
  toYear,
  keepAhead,
}: {
  label?: string;
  month: string;
  onChange: (month: string) => void;
  /**
   * Picking a month that has already passed this year moves it to next
   * year, so choosing "January" in December means the coming January.
   */
  keepAhead?: boolean;
  /** The years offered; by default the last ten and next year. */
  fromYear?: number;
  toYear?: number;
}) {
  const { t } = useTranslation();
  const year = Number(month.slice(0, 4));
  const monthNumber = month.slice(5, 7);
  const thisYear = Number(monthUtils.currentMonth().slice(0, 4));
  const first = Math.min(year, fromYear ?? thisYear - 10);
  const last = Math.max(year, toYear ?? thisYear + 1);
  const years: number[] = [];
  // Future-facing pickers (due dates, loans) list years forwards.
  const isForward = toYear != null && toYear > thisYear + 1;
  for (let each = first; each <= last; each++) {
    years.push(each);
  }
  if (!isForward) years.reverse();
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      {label && <span style={{ fontWeight: 600 }}>{label}</span>}
      <select
        aria-label={label ? t('{{label}} month', { label }) : t('Month')}
        value={monthNumber}
        onChange={event => {
          const picked = `${year}-${event.target.value}`;
          onChange(
            keepAhead && picked < monthUtils.currentMonth()
              ? `${year + 1}-${event.target.value}`
              : picked,
          );
        }}
        className={selectClass}
      >
        {Array.from({ length: 12 }, (_, index) => {
          const value = String(index + 1).padStart(2, '0');
          return (
            <option key={value} value={value}>
              {monthUtils.format(`${year}-${value}`, 'MMMM')}
            </option>
          );
        })}
      </select>
      <select
        aria-label={label ? t('{{label}} year', { label }) : t('Year')}
        value={year}
        onChange={event => onChange(`${event.target.value}-${monthNumber}`)}
        className={selectClass}
      >
        {years.map(each => (
          <option key={each} value={each}>
            {each}
          </option>
        ))}
      </select>
    </span>
  );
}

function Check({
  isChecked,
  isDisabled,
  onChange,
  children,
}: {
  isChecked: boolean;
  isDisabled?: boolean;
  onChange: (isChecked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        fontSize: 14,
        cursor: isDisabled ? 'default' : 'pointer',
        opacity: isDisabled ? 0.5 : 1,
      }}
    >
      <input
        type="checkbox"
        checked={isChecked}
        disabled={isDisabled}
        onChange={event => onChange(event.target.checked)}
        style={{ accentColor: gw.gold, width: 15, height: 15, margin: 0 }}
      />
      {children}
    </label>
  );
}
