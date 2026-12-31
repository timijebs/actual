import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import * as monthUtils from '@actual-app/core/shared/months';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { splitEmoji } from '#components/guapwise/planUtils';
import { gw } from '#components/guapwise/tokens';
import { useFx } from '#components/guapwise/useCurrency';
import { useRechartsAnimation } from '#components/reports/chart-theme';
import { usePayeesById } from '#hooks/usePayees';

import {
  average,
  buildIncomeExpenseTable,
  buildMonthTotals,
  buildNetWorth,
} from './reflectData';
import type { MonthTotals, NetWorthPoint, TableRow } from './reflectData';
import {
  axisTick,
  Card,
  ChartMessage,
  LegendChips,
  longMonth,
  Money,
  shortMonth,
  Stat,
  StatGrid,
  StatRow,
  TooltipBox,
  useAxisMoney,
  useChartSize,
} from './ReflectParts';
import { ReflectTable } from './ReflectTable';
import type { TableLine } from './ReflectTable';
import {
  useAccountRows,
  useAgeOfMoney,
  useCategoryMeta,
  useCategoryRows,
  useIncomePayeeRows,
} from './useReflectData';
import type { ReflectFilters } from './useReflectData';

function Loading() {
  return (
    <Card>
      <ChartMessage>
        <Trans>Loading…</Trans>
      </ChartMessage>
    </Card>
  );
}

function Signed({ value }: { value: number }) {
  return (
    <>
      {value > 0 ? '+' : ''}
      <Money value={value} />
    </>
  );
}

export function NetWorth({
  filters,
  months,
}: {
  filters: ReflectFilters;
  months: string[];
  rangeLabel: string;
}) {
  const { t } = useTranslation();
  const animation = useRechartsAnimation();
  const chart = useChartSize();
  const axisMoney = useAxisMoney();
  const rows = useAccountRows(filters);
  const fx = useFx();

  if (!rows) return <Loading />;

  // Accounts in another currency count at each month's closing rate, so a
  // drop in the naira shows as a dip without entering anything.
  const points = buildNetWorth(rows, months, (account, balance, month) =>
    fx.toBase(account, balance, monthUtils.lastDayOfMonth(month)),
  );
  const first = points[0];
  const last = points[points.length - 1];
  const change = last && first ? last.netWorth - first.netWorth : 0;

  return (
    <>
      <Card>
        <StatRow>
          <Stat
            label={t('Net worth')}
            value={<Money value={last?.netWorth ?? 0} />}
            size="big"
            tone={(last?.netWorth ?? 0) < 0 ? 'bad' : 'plain'}
            note={last ? longMonth(last.month) : undefined}
          />
          {points.length > 1 && (
            <Stat
              label={t('Change')}
              value={<Signed value={change} />}
              tone={change > 0 ? 'good' : change < 0 ? 'bad' : 'plain'}
              note={t('Since {{month}}', { month: longMonth(first.month) })}
            />
          )}
          <Stat
            label={t('Assets')}
            value={<Money value={last?.assets ?? 0} />}
            tone="good"
          />
          <Stat
            label={t('Debts')}
            value={<Money value={last?.debts ?? 0} />}
            tone={(last?.debts ?? 0) < 0 ? 'bad' : 'plain'}
          />
        </StatRow>
        <div style={{ height: chart.height }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={points}
              stackOffset="sign"
              margin={chart.margin}
            >
              <CartesianGrid vertical={false} stroke={gw.line} />
              <XAxis
                dataKey="month"
                tickFormatter={shortMonth}
                tick={axisTick}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tickFormatter={axisMoney}
                tick={axisTick}
                axisLine={false}
                tickLine={false}
                width={chart.axisWidth}
              />
              <ReferenceLine y={0} stroke={gw.tileHover} />
              <Tooltip
                cursor={{ fill: gw.surfaceRaised, fillOpacity: 0.5 }}
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as
                    | NetWorthPoint
                    | undefined;
                  if (!active || !point) return null;
                  return (
                    <TooltipBox
                      title={longMonth(point.month)}
                      rows={[
                        {
                          label: t('Assets'),
                          value: point.assets,
                          color: gw.green,
                        },
                        {
                          label: t('Debts'),
                          value: point.debts,
                          color: gw.red,
                        },
                        {
                          label: t('Net worth'),
                          value: point.netWorth,
                          color: gw.gold,
                        },
                      ]}
                    />
                  );
                }}
              />
              <Bar
                dataKey="assets"
                stackId="nw"
                fill={gw.green}
                fillOpacity={0.85}
                maxBarSize={64}
                {...animation}
              />
              <Bar
                dataKey="debts"
                stackId="nw"
                fill={gw.red}
                fillOpacity={0.85}
                maxBarSize={64}
                {...animation}
              />
              <Line
                type="monotone"
                dataKey="netWorth"
                stroke={gw.gold}
                strokeWidth={3}
                dot={{ r: 3, fill: gw.gold, strokeWidth: 0 }}
                {...animation}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <LegendChips
          items={[
            { label: t('Assets'), color: gw.green },
            { label: t('Debts'), color: gw.red },
            { label: t('Net worth'), color: gw.gold, kind: 'line' },
          ]}
        />
      </Card>

      <Card padding={8}>
        <ReflectTable
          headers={[
            t('Month'),
            t('Assets'),
            t('Debts'),
            t('Net worth'),
            t('Change'),
          ]}
          phone={{ main: 2, under: 3, notes: [0, 1] }}
          lines={points
            .map((point, index) => {
              const previous = points[index - 1];
              const monthChange = previous
                ? point.netWorth - previous.netWorth
                : null;
              return {
                key: point.month,
                kind: 'flat' as const,
                label: <strong>{longMonth(point.month)}</strong>,
                cells: [
                  <Money key="a" value={point.assets} />,
                  <Money key="d" value={point.debts} />,
                  <strong key="n">
                    <Money value={point.netWorth} />
                  </strong>,
                  monthChange == null ? (
                    <span key="c" style={{ color: gw.muted }}>
                      —
                    </span>
                  ) : (
                    <span
                      key="c"
                      style={{
                        color:
                          monthChange > 0
                            ? gw.green
                            : monthChange < 0
                              ? gw.red
                              : gw.muted,
                      }}
                    >
                      <Signed value={monthChange} />
                    </span>
                  ),
                ],
              };
            })
            .reverse()}
        />
      </Card>
    </>
  );
}

function displayName(name: string) {
  const { emoji, label } = splitEmoji(name);
  return emoji ? `${emoji} ${label}` : label;
}

export function IncomeExpense({
  filters,
  months,
  incomeCategoryIds,
}: {
  filters: ReflectFilters;
  months: string[];
  rangeLabel: string;
  incomeCategoryIds: string[];
}) {
  const { t } = useTranslation();
  const animation = useRechartsAnimation();
  const chart = useChartSize();
  const axisMoney = useAxisMoney();
  const rows = useCategoryRows(filters);
  const payeeRows = useIncomePayeeRows(filters, incomeCategoryIds);
  const { data: payeesById } = usePayeesById();
  const { categories, grouped } = useCategoryMeta();
  const { isNarrowWidth } = useResponsive();
  const [flipped, setFlipped] = useState<string[]>([]);

  if (!rows || !payeeRows) return <Loading />;

  const totals = buildMonthTotals(rows, categories, months);
  const income = totals.reduce((sum, entry) => sum + entry.income, 0);
  const expense = totals.reduce((sum, entry) => sum + entry.expense, 0);
  const net = income - expense;
  const savingsRate = income > 0 ? Math.round((net / income) * 100) : null;

  const table = buildIncomeExpenseTable({
    payeeRows,
    categoryRows: rows,
    categories,
    groupOrder: grouped
      .filter(group => !group.is_income)
      .map(group => ({
        id: group.id,
        name: group.name,
        categoryIds: (group.categories ?? []).map(category => category.id),
      })),
    months,
    payeeName: id => (id && payeesById?.[id]?.name) || t('No payee'),
  });

  // A phone starts with the totals; a tap opens what is in them
  const isOpen = (key: string) =>
    (!isNarrowWidth || key === 'expense') !== flipped.includes(key);
  const toggle = (key: string) =>
    setFlipped(current =>
      current.includes(key)
        ? current.filter(other => other !== key)
        : [...current, key],
    );
  const cells = (row: TableRow, isBold?: boolean) => {
    const values = [...row.values, row.average, row.total];
    return values.map((value, index) => (
      <span
        key={index}
        style={{
          color: value === 0 ? gw.muted : undefined,
          fontWeight: isBold ? 700 : undefined,
        }}
      >
        <Money value={value} />
      </span>
    ));
  };

  const lines: TableLine[] = [
    {
      key: 'income',
      kind: 'section',
      label: t('Income'),
      color: gw.green,
      isOpen: isOpen('income'),
      onToggle: () => toggle('income'),
    },
  ];
  if (isOpen('income')) {
    for (const row of table.income.rows) {
      lines.push({
        key: `income-${row.id}`,
        kind: 'row',
        label: row.name,
        cells: cells(row),
      });
    }
  }
  lines.push({
    key: 'income-total',
    kind: 'total',
    label: t('Total income'),
    cells: cells(table.income.total, true),
  });
  lines.push({
    key: 'expense',
    kind: 'section',
    label: t('Expense'),
    color: gw.red,
    isOpen: isOpen('expense'),
    onToggle: () => toggle('expense'),
  });
  if (isOpen('expense')) {
    for (const group of table.expense.groups) {
      const groupKey = `group-${group.id}`;
      lines.push({
        key: groupKey,
        kind: 'group',
        label: displayName(group.name),
        cells: isOpen(groupKey) ? undefined : cells(group.total, true),
        isOpen: isOpen(groupKey),
        onToggle: () => toggle(groupKey),
      });
      if (isOpen(groupKey)) {
        for (const row of group.rows) {
          lines.push({
            key: `cat-${row.id}`,
            kind: 'row',
            label: displayName(row.name),
            cells: cells(row),
          });
        }
        lines.push({
          key: `${groupKey}-total`,
          kind: 'total',
          label: t('Total {{name}}', { name: group.name }),
          cells: cells(group.total, true),
        });
      }
    }
  }
  lines.push({
    key: 'expense-total',
    kind: 'total',
    label: t('Total expenses'),
    cells: cells(table.expense.total, true),
  });
  lines.push({
    key: 'net',
    kind: 'grand',
    label: t('Net income'),
    cells: cells(table.net, true),
  });

  return (
    <>
      <Card>
        <StatRow>
          <Stat
            label={t('Net income')}
            value={<Signed value={net} />}
            size="big"
            tone={net > 0 ? 'good' : net < 0 ? 'bad' : 'plain'}
            note={
              savingsRate != null
                ? t('You kept {{percent}}% of your income.', {
                    percent: savingsRate,
                  })
                : undefined
            }
          />
          <Stat
            label={t('Income')}
            value={<Money value={income} />}
            tone="good"
          />
          <Stat label={t('Expenses')} value={<Money value={expense} />} />
          {months.length > 1 && (
            <Stat
              label={t('Average net per month')}
              value={<Money value={average(totals.map(entry => entry.net))} />}
            />
          )}
        </StatRow>
        <div style={{ height: chart.height }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={totals} barGap={4} margin={chart.margin}>
              <CartesianGrid vertical={false} stroke={gw.line} />
              <XAxis
                dataKey="month"
                tickFormatter={shortMonth}
                tick={axisTick}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tickFormatter={axisMoney}
                tick={axisTick}
                axisLine={false}
                tickLine={false}
                width={chart.axisWidth}
              />
              <ReferenceLine y={0} stroke={gw.tileHover} />
              <Tooltip
                cursor={{ fill: gw.surfaceRaised, fillOpacity: 0.5 }}
                content={({ active, payload }) => {
                  const entry = payload?.[0]?.payload as
                    | MonthTotals
                    | undefined;
                  if (!active || !entry) return null;
                  return (
                    <TooltipBox
                      title={longMonth(entry.month)}
                      rows={[
                        {
                          label: t('Income'),
                          value: entry.income,
                          color: gw.green,
                        },
                        {
                          label: t('Expenses'),
                          value: entry.expense,
                          color: gw.red,
                        },
                        { label: t('Net'), value: entry.net, color: gw.gold },
                      ]}
                    />
                  );
                }}
              />
              <Bar
                dataKey="income"
                fill={gw.green}
                radius={[6, 6, 0, 0]}
                maxBarSize={48}
                {...animation}
              />
              <Bar
                dataKey="expense"
                fill={gw.red}
                radius={[6, 6, 0, 0]}
                maxBarSize={48}
                {...animation}
              />
              <Line
                type="monotone"
                dataKey="net"
                stroke={gw.gold}
                strokeWidth={3}
                dot={{ r: 3, fill: gw.gold, strokeWidth: 0 }}
                {...animation}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <LegendChips
          items={[
            { label: t('Income'), color: gw.green },
            { label: t('Expenses'), color: gw.red },
            { label: t('Net'), color: gw.gold, kind: 'line' },
          ]}
        />
      </Card>

      <Card padding={8}>
        <ReflectTable
          headers={[
            '',
            ...months.map(month => shortMonth(month)),
            t('Average'),
            t('Total'),
          ]}
          phone={
            months.length > 1
              ? { main: months.length + 1, notes: [months.length] }
              : { main: months.length + 1 }
          }
          lines={lines}
        />
      </Card>
    </>
  );
}

export function AgeOfMoney({
  filters,
}: {
  filters: ReflectFilters;
  rangeLabel: string;
}) {
  const { t } = useTranslation();
  const animation = useRechartsAnimation();
  const chart = useChartSize();
  const data = useAgeOfMoney(filters);

  if (!data) return <Loading />;

  const age = data.currentAge;
  const trendText =
    data.trend === 'up'
      ? t('Going up: your money is lasting longer.')
      : data.trend === 'down'
        ? t('Going down: money is spent sooner after it arrives.')
        : t('Holding steady.');
  const days = (value: number) =>
    t('{{count}} days', { count: Math.round(value) });

  return (
    <>
      <Card>
        <Stat
          label={t('Buffer days')}
          value={age == null ? '—' : days(age)}
          size="big"
          tone="gold"
          note={age == null ? undefined : trendText}
        />
        {data.graphData.length === 0 ? (
          <ChartMessage>
            <Trans>Not enough history yet.</Trans>
          </ChartMessage>
        ) : (
          <div style={{ height: chart.height }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.graphData} margin={chart.margin}>
                <defs>
                  <linearGradient id="gw-aom" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={gw.gold} stopOpacity={0.35} />
                    <stop offset="100%" stopColor={gw.gold} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={gw.line} />
                <XAxis
                  dataKey="date"
                  tick={axisTick}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={value => t('{{count}} d', { count: value })}
                  tick={axisTick}
                  axisLine={false}
                  tickLine={false}
                  width={chart.axisWidth}
                  allowDecimals={false}
                />
                <Tooltip
                  cursor={{ stroke: gw.tileHover }}
                  content={({ active, payload }) => {
                    const point = payload?.[0]?.payload as
                      | { date: string; ageOfMoney: number }
                      | undefined;
                    if (!active || !point) return null;
                    return (
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: 12,
                          background: gw.surfaceRaised,
                          border: `1px solid ${gw.line}`,
                          color: gw.text,
                          fontSize: 13,
                        }}
                      >
                        <div style={{ fontWeight: 700 }}>{point.date}</div>
                        <div style={{ color: gw.muted }}>
                          {days(point.ageOfMoney)}
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="ageOfMoney"
                  stroke={gw.gold}
                  strokeWidth={3}
                  fill="url(#gw-aom)"
                  dot={{ r: 3, fill: gw.gold, strokeWidth: 0 }}
                  {...animation}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card>
        <StatGrid columns={1}>
          <p
            style={{
              margin: 0,
              color: gw.muted,
              fontSize: 14,
              lineHeight: 1.6,
            }}
          >
            <Trans>
              Buffer days count how long, on average, your money waits between
              coming in and going out. More days means more breathing room:
              around 30 means this month runs on last month's income.
            </Trans>
          </p>
          {data.graphData.length > 1 && (
            <Stat
              label={t('Change over these dates')}
              value={
                <>
                  {data.graphData[data.graphData.length - 1].ageOfMoney -
                    data.graphData[0].ageOfMoney >
                  0
                    ? '+'
                    : ''}
                  {days(
                    data.graphData[data.graphData.length - 1].ageOfMoney -
                      data.graphData[0].ageOfMoney,
                  )}
                </>
              }
              size="small"
              note={t('Since {{month}}', { month: data.graphData[0].date })}
            />
          )}
        </StatGrid>
        {data.insufficientData && (
          <p style={{ margin: 0, color: gw.muted, fontSize: 13 }}>
            <Trans>
              Some spending happened before enough income was recorded, so early
              months may read low.
            </Trans>
          </p>
        )}
      </Card>
    </>
  );
}
