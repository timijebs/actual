import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';

import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { envelopeBudget } from '#spreadsheet/bindings';

import { AutoAssignList, useAutoAssignPreview } from './AutoAssign';
import { gw } from './tokens';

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
        flex: '0 1 320px',
        minWidth: 280,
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
        </Card>
      )}

      <Card title={t('Cost to be me')}>
        <Line
          label={t("{{month}}'s targets", { month: monthName })}
          value={preview ? format(preview.targets, 'financial') : '…'}
        />
        {preview && preview.underfunded > 0 && (
          <span style={{ fontSize: 13, color: gw.gold, fontWeight: 600 }}>
            <PrivacyFilter>
              {t('{{amount}} more needed to fund every target', {
                amount: format(preview.underfunded, 'financial'),
              })}
            </PrivacyFilter>
          </span>
        )}
      </Card>

      <Card
        title={hasSelection ? t('Auto-Assign selected') : t('Auto-Assign')}
        icon={<BoltIcon />}
      >
        <AutoAssignList month={month} preview={preview} selected={selected} />
      </Card>
    </aside>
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
          fontWeight: 700,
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
        fontWeight: isBold ? 800 : 500,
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
