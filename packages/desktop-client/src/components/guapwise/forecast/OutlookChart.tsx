import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { Outlook } from '@actual-app/core/server/forecast/guapwise-outlook';
import * as monthUtils from '@actual-app/core/shared/months';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import {
  axisTick,
  Money,
  TooltipBox,
  useAxisMoney,
} from '#components/guapwise/reflect/ReflectParts';
import { gw, gwChart } from '#components/guapwise/tokens';
import { useRechartsAnimation } from '#components/reports/chart-theme';

import { chartRows, dayNumber, isExpectedAccount } from './outlookData';
import type { OutlookChartRow } from './outlookData';

/** A line's colour: gold for expected money, then the chart palette. */
export function outlookColors(outlook: Outlook) {
  const colors = new Map<string, string>();
  let next = 0;
  for (const account of outlook.accounts) {
    if (isExpectedAccount(account)) {
      colors.set(account.id, gw.gold);
    } else {
      colors.set(account.id, gwChart[1 + (next % (gwChart.length - 2))]);
      next++;
    }
  }
  return colors;
}

function monthTicks(startDate: string, endDate: string) {
  const ticks: Array<{ x: number; label: string }> = [];
  for (const month of monthUtils.rangeInclusive(
    monthUtils.monthFromDate(startDate),
    monthUtils.monthFromDate(endDate),
  )) {
    const first = monthUtils.firstDayOfMonth(month);
    if (first > startDate && first <= endDate) {
      ticks.push({
        x: dayNumber(first),
        label: monthUtils.format(
          month,
          month.endsWith('-01') ? 'MMM yyyy' : 'MMM',
        ),
      });
    }
  }
  return ticks;
}

/**
 * Account balances for the months ahead, one stepped line per account (or
 * one line for all together). Money moves on the day it is scheduled, so
 * lines step rather than slope.
 */
export function OutlookChart({
  outlook,
  accountIds,
  view = 'accounts',
  height,
  compact = false,
}: {
  outlook: Outlook;
  /** Which accounts to draw; null or left out means all. */
  accountIds?: string[] | null;
  /** Glance: one line, green above zero and red below, its lowest point marked. */
  view?: 'accounts' | 'together' | 'glance';
  height: number;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const animation = useRechartsAnimation();
  const axisMoney = useAxisMoney();
  const rows = chartRows(outlook, accountIds);
  const gradientId = `outlook-split-${useId().replace(/:/g, '')}`;
  const totals = rows.map(row => row.total);
  const top = Math.max(0, ...totals);
  const bottom = Math.min(0, ...totals);
  const lowestRow = rows.reduce<OutlookChartRow | null>(
    (low, row) => (!low || row.total < low.total ? row : low),
    null,
  );
  // Where zero sits on the line, from its top (0) to its bottom (1)
  const zeroAt = top === bottom ? 1 : top / (top - bottom);
  const hasRange = Math.max(...totals) !== Math.min(...totals);
  const accounts = outlook.accounts.filter(
    account => !accountIds || accountIds.includes(account.id),
  );
  const colors = outlookColors(outlook);
  const ticks = monthTicks(outlook.startDate, outlook.endDate);
  const labels = new Map(ticks.map(tick => [tick.x, tick.label]));

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={rows}
          margin={{ top: 8, right: 12, left: compact ? 0 : 4, bottom: 0 }}
        >
          <CartesianGrid vertical={false} stroke={gw.line} />
          <XAxis
            type="number"
            dataKey="x"
            domain={[dayNumber(outlook.startDate), dayNumber(outlook.endDate)]}
            ticks={ticks.map(tick => tick.x)}
            tickFormatter={x => labels.get(x) ?? ''}
            tick={axisTick}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            hide={view === 'glance'}
            domain={[
              (min: number) => Math.min(min, 0),
              (max: number) => Math.max(max, 0),
            ]}
            tickFormatter={axisMoney}
            tick={axisTick}
            axisLine={false}
            tickLine={false}
            width={compact ? 58 : 84}
          />
          <ReferenceLine
            y={0}
            stroke={gw.red}
            strokeDasharray="4 4"
            strokeOpacity={0.7}
          />
          <Tooltip
            cursor={{ stroke: gw.muted, strokeOpacity: 0.4 }}
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as OutlookChartRow | undefined;
              if (!active || !row) return null;
              const moves = row.moves.slice(0, 5);
              return (
                <TooltipBox
                  title={monthUtils.format(row.date, 'EEE d MMM yyyy')}
                  rows={
                    view !== 'accounts'
                      ? [
                          {
                            label: t('All together'),
                            value: row.total,
                            color: gw.gold,
                          },
                        ]
                      : accounts.map(account => ({
                          label: account.name,
                          value: (row[account.id] as number) ?? 0,
                          color: colors.get(account.id),
                        }))
                  }
                  footer={
                    moves.length > 0 && (
                      <div
                        style={{
                          marginTop: 8,
                          paddingTop: 6,
                          borderTop: `1px solid ${gw.line}`,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 2,
                        }}
                      >
                        {moves.map((move, index) => (
                          <div
                            key={index}
                            style={{
                              display: 'flex',
                              gap: 8,
                              color: gw.muted,
                              fontSize: 12,
                            }}
                          >
                            <span style={{ flex: 1 }}>
                              {move.name ?? t('Already recorded')}
                            </span>
                            <Money value={move.amount} />
                          </div>
                        ))}
                        {row.moves.length > moves.length && (
                          <span style={{ color: gw.muted, fontSize: 12 }}>
                            {t('and {{count}} more', {
                              count: row.moves.length - moves.length,
                            })}
                          </span>
                        )}
                      </div>
                    )
                  }
                />
              );
            }}
          />
          {view === 'glance' ? (
            <>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={gw.green} />
                  <stop offset={zeroAt} stopColor={gw.green} />
                  <stop offset={zeroAt} stopColor={gw.red} />
                  <stop offset="1" stopColor={gw.red} />
                </linearGradient>
              </defs>
              <Line
                type="stepAfter"
                dataKey="total"
                stroke={
                  // A flat line has no height for a gradient to follow
                  hasRange ? `url(#${gradientId})` : top > 0 ? gw.green : gw.red
                }
                strokeWidth={3}
                dot={false}
                {...animation}
              />
              {lowestRow && hasRange && (
                <ReferenceDot
                  x={lowestRow.x}
                  y={lowestRow.total}
                  r={5}
                  fill={lowestRow.total < 0 ? gw.red : gw.gold}
                  stroke={gw.surface}
                  strokeWidth={2}
                />
              )}
            </>
          ) : view === 'together' ? (
            <Line
              type="stepAfter"
              dataKey="total"
              stroke={gw.gold}
              strokeWidth={3}
              dot={false}
              {...animation}
            />
          ) : (
            accounts.map(account => (
              <Line
                key={account.id}
                type="stepAfter"
                dataKey={account.id}
                stroke={colors.get(account.id)}
                strokeWidth={compact ? 2 : 2.5}
                strokeDasharray={isExpectedAccount(account) ? '5 4' : undefined}
                dot={false}
                {...animation}
              />
            ))
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
