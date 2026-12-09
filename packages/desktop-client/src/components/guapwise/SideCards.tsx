import { useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';
import { useQuery } from '@tanstack/react-query';

import { budgetBoundsQueries } from '#budget';
import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { SheetNameProvider } from '#hooks/useSheetName';
import { envelopeBudget } from '#spreadsheet/bindings';

import { AutoAssignList, useAutoAssignPreview } from './AutoAssign';
import { ChevronDownIcon } from './PlanTable';
import { RefundsCard } from './Refunds';
import { gw, scrollAreaClass } from './tokens';

type SideCardsProps = {
  month: string;
  selected: string[];
  onClearSelection: () => void;
  /** Two-month view: both months, to Quick fill them together. */
  months?: string[];
  isBothMonths?: boolean;
  onToggleBothMonths?: () => void;
  /** A card above the others, such as the balance outlook in a forecast. */
  extraTop?: ReactNode;
};

export function SideCards({
  month,
  selected,
  onClearSelection,
  months = [month],
  isBothMonths = false,
  onToggleBothMonths,
  extraTop,
}: SideCardsProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const preview = useAutoAssignPreview(month, selected);
  const fillMonths = isBothMonths && months.length > 1 ? months : [month];
  const fillPreview = useAutoAssignPreview(month, selected, fillMonths);
  const hasSelection = selected.length > 0;
  const totalBudgeted =
    useEnvelopeSheetValue(envelopeBudget.totalBudgeted) ?? 0;
  const totalSpent = useEnvelopeSheetValue(envelopeBudget.totalSpent) ?? 0;
  const totalBalance = useEnvelopeSheetValue(envelopeBudget.totalBalance) ?? 0;
  const monthName = monthUtils.format(month, 'MMMM');

  return (
    <aside
      className={scrollAreaClass}
      aria-label={t('Month summary and quick fill')}
      style={{
        // Fills the pane column in PlanPage, below the actions strip.
        flex: 1,
        minHeight: 0,
        // The pane scrolls on its own, like YNAB's.
        overflowY: 'auto',
        paddingBottom: 24,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      {extraTop}
      {hasSelection ? (
        <Card
          title={t('{{count}} categories selected', { count: selected.length })}
          action={
            <button
              type="button"
              onClick={onClearSelection}
              className={css({
                border: 0,
                padding: '4px 8px',
                borderRadius: 8,
                background: 'transparent',
                color: gw.lilac,
                font: 'inherit',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                '&:hover': { background: gw.tile },
              })}
            >
              <Trans>Clear</Trans>
            </button>
          }
        >
          <Line
            label={t('Carried over')}
            value={preview ? format(preview.leftover, 'financial') : '…'}
          />
          <Line
            label={t('Assigned in {{month}}', { month: monthName })}
            value={preview ? format(preview.assigned, 'financial') : '…'}
          />
          <Line
            label={t('Activity')}
            value={preview ? format(preview.activity, 'financial') : '…'}
          />
          <Divider />
          <Line
            label={t('Available')}
            value={preview ? format(preview.available, 'financial') : '…'}
            isBold
          />
          <Divider />
          <CostToBeMe month={month} preview={preview} />
        </Card>
      ) : (
        <Card title={t('{{month}} at a glance', { month: monthName })}>
          <Line
            label={t('Carried over')}
            // What the categories brought in from last month, so the four
            // lines add up: carried + assigned + activity = available.
            value={format(
              totalBalance + totalBudgeted - totalSpent,
              'financial',
            )}
          />
          <Line
            label={t('Assigned in {{month}}', { month: monthName })}
            value={format(-totalBudgeted, 'financial')}
          />
          <Line label={t('Activity')} value={format(totalSpent, 'financial')} />
          <Divider />
          <Line
            label={t('Available')}
            value={format(totalBalance, 'financial')}
            isBold
          />
          <Divider />
          <CostToBeMe month={month} preview={preview} />
        </Card>
      )}

      <Card
        title={hasSelection ? t('Quick fill selected') : t('Quick fill')}
        icon={<BoltIcon />}
        tone="quick"
        action={
          months.length > 1 && onToggleBothMonths ? (
            <BothMonthsToggle
              isOn={isBothMonths}
              onToggle={onToggleBothMonths}
            />
          ) : undefined
        }
      >
        {isBothMonths && months.length > 1 && <FillsNote months={months} />}
        <AutoAssignList
          month={month}
          months={fillMonths}
          preview={fillPreview}
          selected={selected}
        />
      </Card>

      <RefundsCard />

      {/* Like YNAB, only from this month on: past months have nothing
          ahead to explain. */}
      {month >= monthUtils.currentMonth() && <FutureMonths month={month} />}
    </aside>
  );
}

/**
 * Like YNAB's "Cost to Be Me": what this month's targets add up to, plus
 * the scheduled bills of categories that have no target. It shares the
 * summary card, as in YNAB.
 */
function CostToBeMe({
  month,
  preview,
}: {
  month: string;
  preview: ReturnType<typeof useAutoAssignPreview>;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  return (
    <>
      <h3 style={{ margin: '4px 0 0', fontSize: 15, fontWeight: 600 }}>
        <Trans>What my month costs</Trans>
      </h3>
      <Line
        label={t("{{month}}'s targets", {
          month: monthUtils.format(month, 'MMMM'),
        })}
        value={preview ? format(preview.targets, 'financial') : '…'}
      />
      {preview && preview.bills > 0 && (
        <>
          <Line
            label={t('Bills without a target')}
            value={format(preview.bills, 'financial')}
          />
          <Line
            label={t('In total')}
            value={format(preview.targets + preview.bills, 'financial')}
            isBold
          />
        </>
      )}
      {month === monthUtils.currentMonth() && (
        <NextMonthTargets month={monthUtils.addMonths(month, 1)} />
      )}
      {preview && preview.underfunded > 0 && (
        <span style={{ fontSize: 13, color: gw.gold, fontWeight: 500 }}>
          <PrivacyFilter>
            {preview.bills > 0
              ? t('{{amount}} still to go across your targets and bills', {
                  amount: format(preview.underfunded, 'financial'),
                })
              : t('{{amount}} still to go across your targets', {
                  amount: format(preview.underfunded, 'financial'),
                })}
          </PrivacyFilter>
        </span>
      )}
    </>
  );
}

/** Next month's costs, so a bigger month ahead doesn't surprise. */
function NextMonthTargets({ month }: { month: string }) {
  const { t } = useTranslation();
  const format = useFormat();
  const preview = useAutoAssignPreview(month, []);
  const name = monthUtils.format(month, 'MMMM');
  return (
    <SheetNameProvider name={monthUtils.sheetForMonth(month)}>
      <Line
        label={
          preview && preview.bills > 0
            ? t("{{month}}'s targets and bills", { month: name })
            : t("{{month}}'s targets", { month: name })
        }
        value={
          preview ? format(preview.targets + preview.bills, 'financial') : '…'
        }
        isMuted
      />
    </SheetNameProvider>
  );
}

/**
 * YNAB's "Assigned in Future Months": money already set aside in later
 * months. It explains why Ready to Assign is lower than this month alone.
 */
function FutureMonths({ month }: { month: string }) {
  const { data: bounds } = useQuery(budgetBoundsQueries.bounds());
  const months =
    bounds && bounds.end > month
      ? monthUtils.rangeInclusive(monthUtils.addMonths(month, 1), bounds.end)
      : [];
  const { t } = useTranslation();

  return (
    <div
      className={css({
        // Months with nothing assigned render nothing; with none left, the
        // card shows a short note instead.
        '&:has(.gw-future-line) .gw-future-empty': { display: 'none' },
      })}
    >
      <Card title={t('Set aside for later months')}>
        {months.map(future => (
          <SheetNameProvider
            key={future}
            name={monthUtils.sheetForMonth(future)}
          >
            <FutureMonthLine month={future} />
          </SheetNameProvider>
        ))}
        <span
          className="gw-future-empty"
          style={{ fontSize: 14, color: gw.muted }}
        >
          <Trans>Nothing assigned ahead yet.</Trans>
        </span>
      </Card>
    </div>
  );
}

function FutureMonthLine({ month }: { month: string }) {
  const { t } = useTranslation();
  const format = useFormat();
  const totalBudgeted =
    useEnvelopeSheetValue(envelopeBudget.totalBudgeted) ?? 0;
  const preview = useAutoAssignPreview(month, []);
  if (totalBudgeted === 0) return null;
  // What's assigned in that month, set against that month's targets.
  const assigned = -totalBudgeted;
  const costs = preview ? preview.targets + preview.bills : 0;
  const progress =
    costs > 0
      ? Math.min(
          100,
          // Any amount assigned shows at least a sliver.
          assigned > 0 ? Math.max(1, Math.round((assigned / costs) * 100)) : 0,
        )
      : 100;
  return (
    <div
      className="gw-future-line"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        fontSize: 14,
      }}
    >
      <span
        title={t('{{progress}}% of its targets assigned', { progress })}
        style={{
          display: 'flex',
          color: progress >= 100 ? gw.green : gw.lilac,
        }}
      >
        <FillRing progress={progress} />
      </span>
      <span style={{ color: gw.muted, flex: 1 }}>
        {monthUtils.format(month, 'MMMM yyyy')}
      </span>
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>
        <PrivacyFilter>{format(-totalBudgeted, 'financial')}</PrivacyFilter>
      </span>
    </div>
  );
}

/** A ring that fills like a pie as a month's targets get covered. */
function FillRing({ progress }: { progress: number }) {
  // A sliver stays visible, so a little assigned never looks like none.
  const clamped = Math.min(99.9, Math.max(progress > 0 ? 6 : 0, progress));
  const angle = (clamped / 100) * 2 * Math.PI;
  const x = 8 + 4 * Math.sin(angle);
  const y = 8 - 4 * Math.cos(angle);
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
      <circle
        cx="8"
        cy="8"
        r="6.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      {progress >= 100 ? (
        <circle cx="8" cy="8" r="4" fill="currentColor" />
      ) : (
        progress > 0 && (
          <path
            d={`M8 8 L8 4 A4 4 0 ${clamped > 50 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`}
            fill="currentColor"
          />
        )
      )}
    </svg>
  );
}

type CardProps = {
  title: string;
  icon?: ReactNode;
  /** Shown on the right of the heading, also while the card is closed. */
  action?: ReactNode;
  /** Quick fill's card has its own colours, so it stands apart. */
  tone?: 'plain' | 'quick';
  children: ReactNode;
};

/**
 * A side-pane card. A click anywhere on its heading folds it away, like
 * YNAB's, and the heading's own button does the same from the keyboard.
 */
export function Card({
  title,
  icon,
  action,
  tone = 'plain',
  children,
}: CardProps) {
  const [isOpen, setIsOpen] = useState(true);
  return (
    <section
      style={{
        padding: 16,
        borderRadius: 16,
        background: tone === 'quick' ? gw.quickCard : gw.surface,
        border: `1px solid ${tone === 'quick' ? gw.quickLine : gw.line}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a bigger mouse target; the heading's button does the same from the keyboard */}
      <div
        onClick={event => {
          const target = event.target;
          if (target instanceof Element && target.closest('button, a, input')) {
            return;
          }
          setIsOpen(!isOpen);
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          margin: isOpen ? '-4px 0 4px' : '-4px 0',
          cursor: 'pointer',
        }}
      >
        <h2 style={{ margin: 0, display: 'flex', minWidth: 0 }}>
          <button
            type="button"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
            className={css({
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '4px 0',
              border: 0,
              background: 'transparent',
              color: gw.text,
              font: 'inherit',
              fontSize: 16,
              fontWeight: 600,
              textAlign: 'left',
              cursor: 'pointer',
            })}
          >
            {icon && (
              <span style={{ color: gw.gold, display: 'flex' }}>{icon}</span>
            )}
            {title}
            <span
              aria-hidden="true"
              style={{
                display: 'flex',
                color: gw.muted,
                transform: isOpen ? undefined : 'rotate(-90deg)',
                transition: 'transform 120ms',
              }}
            >
              <ChevronDownIcon />
            </span>
          </button>
        </h2>
        {action && (
          <span style={{ marginLeft: 'auto', display: 'flex' }}>{action}</span>
        )}
      </div>
      {isOpen && children}
    </section>
  );
}

export function Line({
  label,
  value,
  isBold,
  isMuted,
}: {
  label: string;
  value: string;
  isBold?: boolean;
  /** For a side note, like next month's figure. */
  isMuted?: boolean;
}) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        gap: 12,
        fontSize: isBold ? 15 : 14,
        fontWeight: isBold ? 600 : 400,
      }}
    >
      <span style={{ color: isBold ? gw.text : gw.muted }}>{label}</span>
      <span
        style={{
          color: isMuted ? gw.muted : gw.text,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <PrivacyFilter>{value}</PrivacyFilter>
      </span>
    </div>
  );
}

export function Divider() {
  return <div style={{ height: 1, background: gw.line }} />;
}

export function BoltIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M13 2L4 14h7l-1 8 9-12h-7z" />
    </svg>
  );
}

/** Says which months Quick fill fills, in order. */
export function FillsNote({ months }: { months: string[] }) {
  return (
    <p style={{ margin: 0, fontSize: 13, color: gw.muted }}>
      <Trans>
        Fills {{ first: monthUtils.format(months[0], 'MMMM') }}, then{' '}
        {{ second: monthUtils.format(months[1], 'MMMM') }}.
      </Trans>
    </p>
  );
}

/** Two-month view: Quick fill one month, or both together. */
export function BothMonthsToggle({
  isOn,
  onToggle,
}: {
  isOn: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={isOn}
      onClick={onToggle}
      className={css({
        marginLeft: 'auto',
        padding: '3px 10px',
        borderRadius: 999,
        border: `1px solid ${isOn ? gw.gold : gw.quickLine}`,
        background: isOn ? gw.goldSoft : 'transparent',
        color: isOn ? gw.gold : gw.muted,
        font: 'inherit',
        fontSize: 12,
        fontWeight: 600,
        cursor: 'pointer',
        '&:hover': { color: isOn ? gw.gold : gw.text },
      })}
    >
      <Trans>Both months</Trans>
    </button>
  );
}
