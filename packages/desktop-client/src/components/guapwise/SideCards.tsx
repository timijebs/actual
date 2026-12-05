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
import { gw, scrollAreaStyle } from './tokens';

type SideCardsProps = {
  month: string;
  selected: string[];
  onClearSelection: () => void;
};

export function SideCards({
  month,
  selected,
  onClearSelection,
}: SideCardsProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const preview = useAutoAssignPreview(month, selected);
  const hasSelection = selected.length > 0;
  const fromLastMonth =
    useEnvelopeSheetValue(envelopeBudget.fromLastMonth) ?? 0;
  const totalBudgeted =
    useEnvelopeSheetValue(envelopeBudget.totalBudgeted) ?? 0;
  const totalSpent = useEnvelopeSheetValue(envelopeBudget.totalSpent) ?? 0;
  const totalBalance = useEnvelopeSheetValue(envelopeBudget.totalBalance) ?? 0;
  const monthName = monthUtils.format(month, 'MMMM');

  return (
    <aside
      aria-label={t('Month summary and Auto-Assign')}
      style={{
        // On smaller screens the pane gives up width before the table does.
        flex: '0 4 320px',
        minWidth: 260,
        // The pane scrolls on its own, like YNAB's.
        overflowY: 'auto',
        paddingBottom: 24,
        ...scrollAreaStyle,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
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
            label={t('Left over from last month')}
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
        <Card title={t("{{month}}'s summary", { month: monthName })}>
          <Line
            label={t('Left over from last month')}
            value={format(fromLastMonth, 'financial')}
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
        title={hasSelection ? t('Auto-Assign selected') : t('Auto-Assign')}
        icon={<BoltIcon />}
      >
        <AutoAssignList month={month} preview={preview} selected={selected} />
      </Card>

      <FutureMonths month={month} />
    </aside>
  );
}

/**
 * Like YNAB's "Cost to Be Me": what this month's targets add up to. It
 * shares the summary card, as in YNAB.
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
        <Trans>Cost to be me</Trans>
      </h3>
      <Line
        label={t("{{month}}'s targets", {
          month: monthUtils.format(month, 'MMMM'),
        })}
        value={preview ? format(preview.targets, 'financial') : '…'}
      />
      {preview && preview.underfunded > 0 && (
        <span style={{ fontSize: 13, color: gw.gold, fontWeight: 500 }}>
          <PrivacyFilter>
            {t('{{amount}} more needed to fund every target', {
              amount: format(preview.underfunded, 'financial'),
            })}
          </PrivacyFilter>
        </span>
      )}
    </>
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
      <Card title={t('Assigned in future months')}>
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
  const format = useFormat();
  const totalBudgeted =
    useEnvelopeSheetValue(envelopeBudget.totalBudgeted) ?? 0;
  if (totalBudgeted === 0) return null;
  return (
    <div className="gw-future-line">
      <Line
        label={monthUtils.format(month, 'MMMM yyyy')}
        value={format(-totalBudgeted, 'financial')}
      />
    </div>
  );
}

type CardProps = {
  title: string;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
};

export function Card({ title, icon, action, children }: CardProps) {
  return (
    <section
      style={{
        padding: 16,
        borderRadius: 16,
        background: gw.surface,
        border: `1px solid ${gw.line}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <h2
        style={{
          margin: '0 0 4px',
          fontSize: 16,
          fontWeight: 600,
          color: gw.text,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        {icon && (
          <span style={{ color: gw.gold, display: 'flex' }}>{icon}</span>
        )}
        {title}
        {action && <span style={{ marginLeft: 'auto' }}>{action}</span>}
      </h2>
      {children}
    </section>
  );
}

export function Line({
  label,
  value,
  isBold,
}: {
  label: string;
  value: string;
  isBold?: boolean;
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
      <span style={{ color: gw.text, fontVariantNumeric: 'tabular-nums' }}>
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
