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
}: {
  value: number;
  onChange: (months: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <Segmented
      label={t('Months ahead')}
      value={String(value)}
      onChange={choice => onChange(Number(choice))}
      options={CHOICES.map(count => [
        String(count),
        t('{{count}} months', { count }),
      ])}
    />
  );
}

/**
 * What the outlook says, in one sentence: the first account that runs short
 * (or that none does), where the accounts are lowest, and inside a forecast
 * whether the money together holds once the expected money is in.
 */
export function OutlookHeadline({ summary }: { summary: OutlookSummary }) {
  const { t } = useTranslation();
  const format = useFormat();

  if (summary.kind === 'none') {
    return null;
  }
  const date = (day: string) => monthUtils.format(day, 'd MMM');
  const { dip, lowest, together } = summary;
  const shown = dip
    ? dip.account.lowest
    : { balance: lowest.balance, date: lowest.date };
  const shownName = dip ? dip.account.name : lowest.account.name;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span
        style={{
          fontSize: 15,
          fontWeight: 700,
          color: dip ? gw.red : gw.green,
        }}
      >
        {dip
          ? dip.isNow
            ? t('{{account}} is below zero today', {
                account: dip.account.name,
              })
            : t('{{account}} runs short on {{date}}', {
                account: dip.account.name,
                date: date(dip.date),
              })
          : t('No account runs short')}
      </span>
      <span style={{ fontSize: 13, color: gw.muted }}>
        <PrivacyFilter>
          {t('Lowest: {{account}} {{amount}} on {{date}}', {
            account: shownName,
            amount: format(shown.balance, 'financial'),
            date: date(shown.date),
          })}
        </PrivacyFilter>
      </span>
      {together && (
        <span style={{ fontSize: 13, color: gw.muted }}>
          {together.belowOn === null
            ? t('With the money you expect, you stay above zero together')
            : together.isNow
              ? t('Even with the money you expect, you are below zero today')
              : t('Even with the money you expect, you run short on {{date}}', {
                  date: date(together.belowOn),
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
