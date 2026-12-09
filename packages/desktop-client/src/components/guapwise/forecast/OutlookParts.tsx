import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';

import { Money, Segmented } from '#components/guapwise/reflect/ReflectParts';
import { gw } from '#components/guapwise/tokens';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';

import type { OutlookSummary } from './outlookData';

const MONTHS_KEY = 'guapwise-outlook-months';
const CHOICES = [3, 6, 12];

/** How far ahead the outlook looks: a per-device choice, 6 months at first. */
export function useOutlookMonths(): [number, (months: number) => void] {
  const [months, setMonthsState] = useState(() => {
    try {
      const saved = Number(window.localStorage.getItem(MONTHS_KEY));
      return CHOICES.includes(saved) ? saved : 6;
    } catch {
      return 6;
    }
  });
  const setMonths = (next: number) => {
    setMonthsState(next);
    try {
      window.localStorage.setItem(MONTHS_KEY, String(next));
    } catch {
      // Not saving the choice is harmless
    }
  };
  return [months, setMonths];
}

/** 3, 6 or 12 months ahead. */
export function MonthsAhead({
  value,
  onChange,
  compact = false,
}: {
  value: number;
  onChange: (months: number) => void;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Segmented
      label={t('Months ahead')}
      value={String(value)}
      onChange={choice => onChange(Number(choice))}
      options={CHOICES.map(count => [
        String(count),
        compact ? String(count) : t('{{count}} months', { count }),
      ])}
    />
  );
}

/** One sentence on the outlook: the first dip below zero, or the lowest point. */
export function OutlookHeadline({ summary }: { summary: OutlookSummary }) {
  const { t } = useTranslation();
  const format = useFormat();

  if (summary.kind === 'none') {
    return null;
  }
  const date = (day: string) => monthUtils.format(day, 'd MMM');
  const lowest = summary.account?.lowest;
  const isBelow = summary.kind === 'below';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span
        style={{
          fontSize: 15,
          fontWeight: 700,
          color: isBelow ? gw.red : gw.green,
        }}
      >
        {isBelow
          ? summary.isNow
            ? t('{{account}} is below zero today', {
                account: summary.account.name,
              })
            : t('{{account}} goes below zero on {{date}}', {
                account: summary.account.name,
                date: date(summary.date),
              })
          : t('No account goes below zero')}
      </span>
      {summary.account && lowest && (
        <span style={{ fontSize: 13, color: gw.muted }}>
          <PrivacyFilter>
            {t('Lowest: {{account}} {{amount}} on {{date}}', {
              account: summary.account.name,
              amount: format(lowest.balance, 'financial'),
              date: date(lowest.date),
            })}
          </PrivacyFilter>
        </span>
      )}
    </div>
  );
}

export function SignedMoney({ value }: { value: number }) {
  return (
    <>
      {value > 0 ? '+' : ''}
      <Money value={value} />
    </>
  );
}
