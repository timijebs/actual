import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';

import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { envelopeBudget } from '#spreadsheet/bindings';

import { AutoAssignList, useAutoAssignPreview } from './AutoAssign';
import { gw } from './tokens';

export function SideCards({ month }: { month: string }) {
  const { t } = useTranslation();
  const format = useFormat();
  const preview = useAutoAssignPreview(month);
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
        gap: 16,
      }}
    >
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

      <Card title={t('Auto-Assign')} icon={<BoltIcon />}>
        <AutoAssignList month={month} preview={preview} />
      </Card>
    </aside>
  );
}

type CardProps = {
  title: string;
  icon?: ReactNode;
  children: ReactNode;
};

function Card({ title, icon, children }: CardProps) {
  return (
    <section
      style={{
        padding: 20,
        borderRadius: 18,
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
          fontWeight: 800,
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
      </h2>
      {children}
    </section>
  );
}

function Line({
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

function Divider() {
  return <div style={{ height: 1, background: gw.line }} />;
}

function BoltIcon() {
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
