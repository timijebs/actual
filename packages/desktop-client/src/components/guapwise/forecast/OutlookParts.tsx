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

/**
 * What the outlook says: whether the money together goes below zero (expected
 * pay counts), when it is lowest, and an account that dips on its own.
 */
export function OutlookHeadline({ summary }: { summary: OutlookSummary }) {
  const { t } = useTranslation();
  const format = useFormat();

  if (summary.kind === 'none') {
    return null;
  }
  const date = (day: string) => monthUtils.format(day, 'd MMM');
  const { together, dip } = summary;
  const isBelow = together.belowOn !== null;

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
          ? together.isNow
            ? t('Your money together is below zero today')
            : t('Your money together goes below zero on {{date}}', {
                date: date(together.belowOn!),
              })
          : t('Your money together stays above zero')}
      </span>
      <span style={{ fontSize: 13, color: gw.muted }}>
        <PrivacyFilter>
          {t('Lowest: {{amount}} on {{date}}', {
            amount: format(together.lowest.balance, 'financial'),
            date: date(together.lowest.date),
          })}
        </PrivacyFilter>
      </span>
      {dip && (
        <span style={{ fontSize: 13, color: gw.muted }}>
          {dip.isNow
            ? t('{{account}} on its own is below zero today', {
                account: dip.account.name,
              })
            : t('{{account}} on its own goes below zero on {{date}}', {
                account: dip.account.name,
                date: date(dip.date),
              })}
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
