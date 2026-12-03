import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Popover } from '@actual-app/components/popover';
import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';

import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { envelopeBudget } from '#spreadsheet/bindings';

import { AutoAssignList, useAutoAssignPreview } from './AutoAssign';
import { CheckIcon, ChevronDownIcon } from './PlanTable';
import { gw } from './tokens';

type PlanHeaderProps = {
  month: string;
  monthCount: number;
  canGoBack: boolean;
  canGoForward: boolean;
  onChangeMonth: (month: string) => void;
  onChangeMonthCount: (count: number) => void;
};

export function PlanHeader({
  month,
  monthCount,
  canGoBack,
  canGoForward,
  onChangeMonth,
  onChangeMonthCount,
}: PlanHeaderProps) {
  const { t } = useTranslation();
  const [isPrivacyEnabledPref, setPrivacyEnabledPref] =
    useSyncedPref('isPrivacyEnabled');
  const isPrivacyEnabled = String(isPrivacyEnabledPref) === 'true';

  return (
    <header
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr auto 1fr',
        alignItems: 'center',
        gap: 16,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <RoundButton
          label={t('Previous month')}
          isDisabled={!canGoBack}
          onPress={() => onChangeMonth(monthUtils.subMonths(month, 1))}
        >
          <ArrowIcon direction="left" />
        </RoundButton>
        <div style={{ padding: '0 6px' }}>
          <h1
            style={{
              margin: 0,
              fontSize: 22,
              fontWeight: 800,
              letterSpacing: '-0.02em',
              color: gw.text,
              whiteSpace: 'nowrap',
            }}
          >
            {monthUtils.format(month, 'MMM yyyy')}
          </h1>
        </div>
        <RoundButton
          label={t('Next month')}
          isDisabled={!canGoForward}
          onPress={() => onChangeMonth(monthUtils.addMonths(month, 1))}
        >
          <ArrowIcon direction="right" />
        </RoundButton>
        {month !== monthUtils.currentMonth() && (
          <button
            type="button"
            onClick={() => onChangeMonth(monthUtils.currentMonth())}
            className={css({
              marginLeft: 6,
              minHeight: 32,
              padding: '0 10px',
              borderRadius: 8,
              border: `1px solid ${gw.line}`,
              background: 'transparent',
              color: gw.lilac,
              font: 'inherit',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
            })}
          >
            <Trans>Today</Trans>
          </button>
        )}
      </div>

      <ReadyToAssign month={month} />

      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div
          role="group"
          aria-label={t('Months shown')}
          style={{
            display: 'flex',
            padding: 3,
            borderRadius: 10,
            background: gw.surface,
            border: `1px solid ${gw.line}`,
          }}
        >
          {[1, 2].map(count => (
            <button
              key={count}
              type="button"
              aria-pressed={monthCount === count}
              aria-label={t('Show {{count}} months', { count })}
              onClick={() => onChangeMonthCount(count)}
              className={css({
                minWidth: 36,
                minHeight: 36,
                borderRadius: 8,
                border: 0,
                background:
                  monthCount === count ? gw.surfaceRaised : 'transparent',
                color: monthCount === count ? gw.text : gw.muted,
                font: 'inherit',
                fontSize: 13,
                fontWeight: 800,
                cursor: 'pointer',
              })}
            >
              {count}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={isPrivacyEnabled}
          aria-label={isPrivacyEnabled ? t('Show amounts') : t('Hide amounts')}
          onClick={() => setPrivacyEnabledPref(String(!isPrivacyEnabled))}
          className={css({
            width: 44,
            height: 44,
            borderRadius: 999,
            border: `1px solid ${gw.line}`,
            background: isPrivacyEnabled ? gw.goldSoft : gw.surface,
            color: isPrivacyEnabled ? gw.gold : gw.text,
            display: 'grid',
            placeItems: 'center',
            cursor: 'pointer',
          })}
        >
          <EyeIcon crossed={isPrivacyEnabled} />
        </button>
      </div>
    </header>
  );
}

function ReadyToAssign({ month }: { month: string }) {
  const { t } = useTranslation();
  const format = useFormat();
  const toBudget = useEnvelopeSheetValue(envelopeBudget.toBudget) ?? 0;
  const preview = useAutoAssignPreview(month, []);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  const isOver = toBudget < 0;
  const isZero = toBudget === 0;
  const background = isOver
    ? gw.overBg
    : isZero
      ? gw.surfaceRaised
      : gw.readyBg;
  const buttonBackground = isOver ? gw.overButton : gw.readyButton;

  const label = isOver
    ? t('Assigned too much')
    : isZero
      ? t('All money assigned')
      : t('Ready to assign');

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 18,
        padding: isZero ? '8px 16px' : '8px 8px 8px 18px',
        borderRadius: 14,
        background,
        color: gw.white,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <span
          style={{
            fontSize: 20,
            fontWeight: 800,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <PrivacyFilter>{format(toBudget, 'financial')}</PrivacyFilter>
        </span>
        <span style={{ fontSize: 12, fontWeight: 700 }}>{label}</span>
      </div>
      {isZero ? (
        <span
          style={{
            width: 28,
            height: 28,
            borderRadius: 999,
            background: gw.green,
            color: gw.onGreen,
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <CheckIcon />
        </span>
      ) : (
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
              minHeight: 40,
              padding: '0 16px',
              borderRadius: 10,
              border: 0,
              background: buttonBackground,
              color: gw.white,
              font: 'inherit',
              fontSize: 15,
              fontWeight: 800,
              cursor: 'pointer',
            })}
          >
            {isOver ? <Trans>Fix</Trans> : <Trans>Assign</Trans>}
            <ChevronDownIcon />
          </button>
          <Popover
            triggerRef={triggerRef}
            isOpen={isOpen}
            onOpenChange={setIsOpen}
            placement="bottom"
            style={{
              padding: 14,
              width: 320,
              background: gw.surface,
              border: `1px solid ${gw.line}`,
              borderRadius: 14,
            }}
          >
            <AutoAssignList
              month={month}
              preview={preview}
              selected={[]}
              onDone={() => setIsOpen(false)}
            />
          </Popover>
        </>
      )}
    </div>
  );
}

type RoundButtonProps = {
  label: string;
  isDisabled?: boolean;
  onPress: () => void;
  children: ReactNode;
};

function RoundButton({
  label,
  isDisabled,
  onPress,
  children,
}: RoundButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={isDisabled}
      onClick={onPress}
      className={css({
        width: 40,
        height: 40,
        borderRadius: 999,
        border: `2px solid ${gw.lilac}`,
        background: 'transparent',
        color: gw.lilac,
        display: 'grid',
        placeItems: 'center',
        cursor: 'pointer',
        '&:disabled': { opacity: 0.35, cursor: 'default' },
        '&:hover:not(:disabled)': { background: gw.tile },
      })}
    >
      {children}
    </button>
  );
}

function ArrowIcon({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={direction === 'left' ? 'M15 18l-6-6 6-6' : 'M9 18l6-6-6-6'} />
    </svg>
  );
}

function EyeIcon({ crossed }: { crossed: boolean }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {crossed && <path d="M3 3l18 18" />}
    </svg>
  );
}
