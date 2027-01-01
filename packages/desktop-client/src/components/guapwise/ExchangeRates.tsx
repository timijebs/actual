import { useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { listen, send } from '@actual-app/core/platform/client/connection';
import type { ExchangeStatus } from '@actual-app/core/server/budget/guapwise-exchange';
import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { useFormat } from '#hooks/useFormat';
import { useLocale } from '#hooks/useLocale';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import { useForecast } from './forecast/forecastStore';
import { GwPopover } from './GwPopover';
import { PhoneIcon } from './phone/icons';
import { Money } from './phone/ui';
import { EditorButton } from './TargetEditor';
import { gw } from './tokens';
import { formatIn, useFx } from './useCurrency';

const QUERY_KEY = 'guapwise-exchange-status';
const TABLES = ['transactions', 'accounts', 'preferences', 'prefs'];
// A new day can count the rates again while the app stays open
const LOOK_AGAIN = 20 * 60 * 1000;

/**
 * What exchange rates did to the money in other currencies this month, or
 * null when the budget has one currency.
 */
function useExchangeStatus(month: string): ExchangeStatus | null {
  const isNeeded = useFx().foreign.size > 0;
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isNeeded) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = listen('sync-event', event => {
      if (
        (event.type === 'success' || event.type === 'applied') &&
        event.tables.some(table => TABLES.includes(table))
      ) {
        clearTimeout(timer);
        timer = setTimeout(
          () => void queryClient.invalidateQueries({ queryKey: [QUERY_KEY] }),
          150,
        );
      }
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [isNeeded, queryClient]);

  const { data } = useQuery({
    queryKey: [QUERY_KEY, month],
    enabled: isNeeded,
    queryFn: () => send('guapwise/exchange-status', { month }),
    placeholderData: keepPreviousData,
    refetchInterval: LOOK_AGAIN,
    refetchOnMount: 'always',
  });
  return isNeeded ? (data ?? null) : null;
}

function useCountNow() {
  const queryClient = useQueryClient();
  return async () => {
    await send('guapwise/exchange-count');
    await queryClient.invalidateQueries({ queryKey: [QUERY_KEY] });
  };
}

/**
 * The line on the Unassigned card: what exchange rates added to it or took
 * from it this month. It only shows once there is something to say.
 */
export function ExchangeRatesLine({
  month,
  isPhone = false,
  colour,
  line,
}: {
  month: string;
  isPhone?: boolean;
  /** The quiet colour of the card it is on. */
  colour: string;
  line: string;
}) {
  const format = useFormat();
  const dispatch = useDispatch();
  const status = useExchangeStatus(month);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const isNow = month === monthUtils.currentMonth();
  if (!status || (status.month === 0 && !(isNow && status.pending !== 0))) {
    return null;
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-guide="exchange-rates"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() =>
          isPhone
            ? dispatch(
                pushModal({
                  modal: {
                    name: 'guapwise-phone-exchange',
                    options: { month },
                  },
                }),
              )
            : setIsOpen(true)
        }
        className={lineClass}
        style={{ borderTop: `1px solid ${line}` }}
      >
        <span style={{ flex: 1, color: colour }}>
          <Trans>Exchange rates</Trans>
        </span>
        <Money size={isPhone ? 15 : 14}>
          {format(
            status.month,
            status.month === 0 ? 'financial' : 'financial-with-sign',
          )}
        </Money>
        <span style={{ display: 'flex', color: colour }}>
          <PhoneIcon name="right" size={15} weight={2.2} />
        </span>
      </button>
      {!isPhone && (
        <GwPopover
          triggerRef={triggerRef}
          isOpen={isOpen}
          onOpenChange={setIsOpen}
          placement="bottom end"
          width={330}
        >
          {isOpen && (
            <ExchangeDetails month={month} onDone={() => setIsOpen(false)} />
          )}
        </GwPopover>
      )}
    </>
  );
}

/** Which accounts are behind it, and what is still to be counted. */
export function ExchangeDetails({
  month,
  onDone,
}: {
  month: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const locale = useLocale();
  const status = useExchangeStatus(month);
  const countNow = useCountNow();
  const { status: forecast } = useForecast();
  const [isBusy, setIsBusy] = useState(false);
  if (!status) return null;
  const isNow = month === monthUtils.currentMonth();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
          <Trans>Exchange rates</Trans>
        </h3>
        <Money size={17} weight={700}>
          {format(
            status.month,
            status.month === 0 ? 'financial' : 'financial-with-sign',
          )}
        </Money>
      </div>
      <p style={noteStyle}>
        <Trans>
          What your money in other currencies gained or lost in{' '}
          {{ month: monthUtils.format(month, 'MMMM', locale) }}. It is already
          in Unassigned.
        </Trans>
      </p>

      {isNow && status.accounts.length > 0 && (
        <ul style={listStyle}>
          {status.accounts.map(account => (
            <li
              key={account.id}
              style={{ display: 'flex', alignItems: 'center', gap: 12 }}
            >
              <span style={nameStyle}>{account.name}</span>
              <span style={{ textAlign: 'right' }}>
                <Money size={14.5}>
                  {formatIn(account.balance, account.code)}
                </Money>
                <span style={{ display: 'block' }}>
                  <Money size={12.5} weight={500} colour={gw.muted}>
                    {'≈ ' + format(account.worth, 'financial')}
                  </Money>
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {isNow && !forecast.active && status.pending !== 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ ...noteStyle, flex: 1 }}>
            {t('{{amount}} more, counted on {{day}}', {
              amount: format(status.pending, 'financial-with-sign'),
              day: monthUtils.format(status.nextCount, 'EEEE d MMMM', locale),
            })}
          </span>
          <div style={{ display: 'flex', flexShrink: 0 }}>
            <EditorButton
              isDisabled={isBusy}
              onPress={() => {
                setIsBusy(true);
                void countNow().finally(onDone);
              }}
            >
              <Trans>Count it now</Trans>
            </EditorButton>
          </div>
        </div>
      )}
    </div>
  );
}

/** Rates moved a lot since Monday: say so, without waiting for the next. */
export function ExchangeBanner({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const format = useFormat();
  const { status: forecast } = useForecast();
  const status = useExchangeStatus(monthUtils.currentMonth());
  const countNow = useCountNow();
  const [isBusy, setIsBusy] = useState(false);
  if (!status?.isBig || status.pending === 0 || forecast.active) return null;
  const amount = format(Math.abs(status.pending), 'financial');

  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: compact ? 'wrap' : 'nowrap',
        gap: 12,
        padding: compact ? '14px 16px' : '10px 12px 10px 18px',
        borderRadius: compact ? 22 : 16,
        background: gw.surface,
        color: gw.text,
        fontSize: 13.5,
      }}
    >
      <span style={{ flex: compact ? '1 1 100%' : 1, minWidth: 0 }}>
        {status.pending < 0
          ? t(
              'Exchange rates moved a lot: your money is worth {{amount}} less.',
              { amount },
            )
          : t(
              'Exchange rates moved a lot: your money is worth {{amount}} more.',
              { amount },
            )}
      </span>
      <div style={{ display: 'flex', flexShrink: 0 }}>
        <EditorButton
          isPrimary
          isDisabled={isBusy}
          onPress={() => {
            setIsBusy(true);
            void countNow().finally(() => setIsBusy(false));
          }}
        >
          <Trans>Count it now</Trans>
        </EditorButton>
      </div>
    </div>
  );
}

const lineClass = css({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  width: '100%',
  margin: '12px 0 0',
  padding: '12px 0 0',
  border: 0,
  background: 'transparent',
  color: 'inherit',
  font: 'inherit',
  fontSize: 13.5,
  textAlign: 'left',
  cursor: 'pointer',
  '&:hover': { opacity: 0.85 },
});

const noteStyle = {
  margin: 0,
  fontSize: 13,
  lineHeight: 1.45,
  color: gw.muted,
} as const;
const listStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  margin: 0,
  padding: 0,
  listStyle: 'none',
} as const;
const nameStyle = {
  flex: 1,
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontSize: 14,
} as const;
