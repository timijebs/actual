import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';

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

const EVERYDAY_KEY = 'guapwise-outlook-everyday';

/** Whether everyday spending is counted: a per-device choice, on at first. */
export function useOutlookEveryday(): [boolean, (on: boolean) => void] {
  const [on, setOnState] = useState(() => {
    try {
      return window.localStorage.getItem(EVERYDAY_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const setOn = (next: boolean) => {
    setOnState(next);
    try {
      window.localStorage.setItem(EVERYDAY_KEY, next ? 'on' : 'off');
    } catch {
      // Not saving the choice is harmless
    }
  };
  return [on, setOn];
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
export function OutlookHeadline({
  summary,
  large = false,
}: {
  summary: OutlookSummary;
  large?: boolean;
}) {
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
          fontSize: large ? 20 : 15,
          fontWeight: 700,
          color: isBelow ? gw.red : gw.green,
        }}
      >
        {isBelow
          ? together.isNow
            ? t('You are below zero today')
            : t('You run short on {{date}}', {
                date: date(together.belowOn!),
              })
          : t('You stay above zero')}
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
            : t('{{account}} on its own runs short on {{date}}', {
                account: dip.account.name,
                date: date(dip.date),
              })}
        </span>
      )}
    </div>
  );
}

/**
 * The switch for counting everyday spending (the average of the last full
 * months, scheduled bills left out), with what it comes to.
 */
export function EverydaySwitch({
  on,
  onChange,
  everyday,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  everyday: { perMonth: number; months: number } | null | undefined;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const note = !on
    ? t('Not counted')
    : everyday
      ? t('About {{amount}} a month, from your last {{months}} months', {
          amount: format(everyday.perMonth, 'financial'),
          months: everyday.months,
        })
      : t('Not enough history yet');

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={t('Count everyday spending')}
      onClick={() => onChange(!on)}
      className={css({
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        width: '100%',
        padding: '8px 10px',
        borderRadius: 10,
        border: 0,
        background: gw.tile,
        color: gw.text,
        font: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
        '&:hover': { background: gw.tileHover },
      })}
    >
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>
          <Trans>Everyday spending</Trans>
        </span>
        <span style={{ display: 'block', fontSize: 12, color: gw.muted }}>
          <PrivacyFilter>{note}</PrivacyFilter>
        </span>
      </span>
      <span
        aria-hidden
        style={{
          flexShrink: 0,
          width: 34,
          height: 20,
          padding: 2,
          borderRadius: 999,
          background: on ? gw.gold : gw.line,
          display: 'flex',
          justifyContent: on ? 'flex-end' : 'flex-start',
        }}
      >
        <span
          style={{
            width: 16,
            height: 16,
            borderRadius: 999,
            background: on ? gw.onGold : gw.muted,
          }}
        />
      </span>
    </button>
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
