import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import * as monthUtils from '@actual-app/core/shared/months';

import { BillsCalendar } from '#components/guapwise/forecast/BillsCalendar';
import {
  OutlookChart,
  outlookColors,
} from '#components/guapwise/forecast/OutlookChart';
import {
  isExpectedAccount,
  summarizeOutlook,
} from '#components/guapwise/forecast/outlookData';
import {
  MonthsAhead,
  OutlookHeadline,
  SignedMoney,
  useOutlookMonths,
} from '#components/guapwise/forecast/OutlookParts';
import { useOutlook } from '#components/guapwise/forecast/useOutlook';
import { gw } from '#components/guapwise/tokens';

import {
  Card,
  ChartMessage,
  LegendChips,
  Money,
  Segmented,
  Stat,
} from './ReflectParts';
import { ReflectTable } from './ReflectTable';

/** The chart's "months ahead" control, shown in place of the date range. */
export function OutlookMonths({
  months,
  onChange,
}: {
  months: number;
  onChange: (months: number) => void;
}) {
  return <MonthsAhead value={months} onChange={onChange} />;
}

/**
 * Where each account's balance is headed: scheduled bills, Pay in N
 * instalments and (inside a forecast) the money you expect.
 */
export function Outlook({
  accountIds,
  months,
}: {
  accountIds: string[] | null;
  months: number;
}) {
  const { t } = useTranslation();
  const [view, setView] = useState<'accounts' | 'together'>('accounts');
  // The same outlook, day by day as a calendar: bills on their days with
  // the money left each evening.
  const [shape, setShape] = useOutlookShape();
  const { isNarrowWidth } = useResponsive();
  const { data: outlook } = useOutlook(months, accountIds);

  if (!outlook) {
    return (
      <Card>
        <ChartMessage>
          <Trans>Loading…</Trans>
        </ChartMessage>
      </Card>
    );
  }
  if (outlook.accounts.length === 0) {
    return (
      <Card>
        <ChartMessage>
          <Trans>No accounts to follow yet.</Trans>
        </ChartMessage>
      </Card>
    );
  }

  const colors = outlookColors(outlook);
  const first = outlook.rows[0];
  const last = outlook.rows[outlook.rows.length - 1];
  const sum = (balances: Record<string, number> | undefined) =>
    outlook.accounts.reduce(
      (total, account) => total + (balances?.[account.id] ?? 0),
      0,
    );
  const now = sum(first?.balances);
  const end = sum(last?.balances);
  const endText = monthUtils.format(outlook.endDate, 'd MMM yyyy');

  return (
    <>
      <Card>
        <div
          style={{
            display: 'flex',
            gap: isNarrowWidth ? '14px 26px' : 40,
            flexWrap: 'wrap',
            alignItems: isNarrowWidth ? 'flex-start' : 'flex-end',
          }}
        >
          <OutlookHeadline summary={summarizeOutlook(outlook, accountIds)} />
          <Stat label={t('Today')} value={<Money value={now} />} />
          <Stat
            label={t('On {{date}}', { date: endText })}
            value={<Money value={end} />}
            tone={end < now ? 'bad' : 'good'}
            note={<SignedMoney value={end - now} />}
          />
          <div
            style={{
              marginLeft: 'auto',
              width: isNarrowWidth ? '100%' : undefined,
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            {shape === 'chart' && (
              <Segmented
                label={t('Show')}
                value={view}
                onChange={setView}
                options={[
                  ['accounts', t('Each account')],
                  ['together', t('All together')],
                ]}
              />
            )}
            <Segmented
              label={t('View')}
              value={shape}
              onChange={setShape}
              options={[
                ['calendar', t('Calendar')],
                ['chart', t('Chart')],
              ]}
            />
          </div>
        </div>
        {shape === 'calendar' ? (
          <BillsCalendar accountIds={accountIds} />
        ) : (
          <>
            <OutlookChart
              outlook={outlook}
              accountIds={accountIds}
              view={view}
              height={isNarrowWidth ? 260 : 400}
            />
            <LegendChips
              items={
                view === 'together'
                  ? [
                      {
                        label: t('All together'),
                        color: gw.gold,
                        kind: 'line',
                      },
                    ]
                  : outlook.accounts
                      .filter(
                        account =>
                          !accountIds || accountIds.includes(account.id),
                      )
                      .map(account => ({
                        label: account.name,
                        color: colors.get(account.id) ?? gw.muted,
                        kind: 'line' as const,
                      }))
              }
            />
          </>
        )}
        <span style={{ fontSize: 13, color: gw.muted }}>
          <Trans>
            Counts your scheduled bills, Pay in N instalments and the money you
            expect. Spending you haven't scheduled isn't in it, so the real
            balances will be a little lower.
          </Trans>
        </span>
      </Card>

      <Card padding={8}>
        <ReflectTable
          headers={[
            t('Account'),
            t('Today'),
            t('Lowest'),
            t('Lowest on'),
            t('On {{date}}', { date: endText }),
          ]}
          phone={{ main: 3, notes: [0, 1] }}
          lines={outlook.accounts
            .filter(account => !accountIds || accountIds.includes(account.id))
            .map(account => ({
              key: account.id,
              kind: 'flat' as const,
              label: (
                <strong
                  style={{
                    color: isExpectedAccount(account) ? gw.gold : undefined,
                  }}
                >
                  {account.name}
                </strong>
              ),
              cells: [
                <Money key="n" value={account.balance} />,
                <span
                  key="l"
                  style={{
                    color: account.lowest.balance < 0 ? gw.red : undefined,
                  }}
                >
                  <Money value={account.lowest.balance} />
                </span>,
                monthUtils.format(account.lowest.date, 'd MMM'),
                <Money key="e" value={last?.balances[account.id] ?? 0} />,
              ],
            }))}
        />
      </Card>
    </>
  );
}

export { useOutlookMonths };

const SHAPE_KEY = 'guapwise-outlook-shape';

/** Calendar, or the chart once chosen; remembered on this device. */
function useOutlookShape() {
  const [shape, setShape] = useState<'chart' | 'calendar'>(() =>
    localStorage.getItem(SHAPE_KEY) === 'chart' ? 'chart' : 'calendar',
  );
  return [
    shape,
    (next: 'chart' | 'calendar') => {
      localStorage.setItem(SHAPE_KEY, next);
      setShape(next);
    },
  ] as const;
}
