import { Trans, useTranslation } from 'react-i18next';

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

import { gw } from '#components/guapwise/tokens';
import { useRechartsAnimation } from '#components/reports/chart-theme';

import { average, buildMonthTotals, buildNetWorth } from './reflectData';
import type { MonthTotals, NetWorthPoint } from './reflectData';
import {
  axisTick,
  ChartCard,
  ChartMessage,
  longMonth,
  Money,
  shortMonth,
  Stat,
  SummaryCard,
  TooltipBox,
  useAxisMoney,
} from './ReflectParts';
import {
  useAccountRows,
  useAgeOfMoney,
  useCategoryMeta,
  useCategoryRows,
} from './useReflectData';
import type { ReflectFilters } from './useReflectData';

function Legend({
  items,
}: {
  items: Array<{ label: string; color: string; kind: 'box' | 'line' }>;
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 18,
        color: gw.muted,
        fontSize: 13,
      }}
    >
      {items.map(item => (
        <span
          key={item.label}
          style={{ display: 'flex', alignItems: 'center', gap: 8 }}
        >
          <span
            style={
              item.kind === 'box'
                ? {
                    width: 12,
                    height: 12,
                    borderRadius: 3,
                    background: item.color,
                  }
                : {
                    width: 18,
                    height: 3,
                    borderRadius: 2,
                    background: item.color,
                  }
            }
          />
          {item.label}
        </span>
      ))}
    </div>
  );
}

export function NetWorth({
  filters,
  months,
  rangeLabel,
}: {
  filters: ReflectFilters;
  months: string[];
  rangeLabel: string;
}) {
  const { t } = useTranslation();
  const animation = useRechartsAnimation();
  const axisMoney = useAxisMoney();
  const rows = useAccountRows(filters);

  if (!rows) {
    return (
      <ChartCard title={t('Net worth')} subtitle={rangeLabel}>
        <ChartMessage>
          <Trans>Loading…</Trans>
        </ChartMessage>
      </ChartCard>
    );
  }

  const points = buildNetWorth(rows, months);
  const first = points[0];
  const last = points[points.length - 1];
  const change = last && first ? last.netWorth - first.netWorth : 0;

  return (
    <>
      <ChartCard title={t('Net worth')} subtitle={rangeLabel}>
        <div style={{ height: 360 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={points}
              stackOffset="sign"
              margin={{ top: 10, right: 8, left: 8, bottom: 0 }}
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
                width={90}
              />
              <ReferenceLine y={0} stroke={gw.tileHover} />
              <Tooltip
                cursor={{ fill: gw.surfaceRaised }}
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
                maxBarSize={48}
                {...animation}
              />
              <Bar
                dataKey="debts"
                stackId="nw"
                fill={gw.red}
                fillOpacity={0.85}
                maxBarSize={48}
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
        <Legend
          items={[
            { label: t('Assets'), color: gw.green, kind: 'box' },
            { label: t('Debts'), color: gw.red, kind: 'box' },
            { label: t('Net worth'), color: gw.gold, kind: 'line' },
          ]}
        />
      </ChartCard>

      <SummaryCard>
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
            value={
              <>
                {change > 0 ? '+' : ''}
                <Money value={change} />
              </>
            }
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
      </SummaryCard>
    </>
  );
}

export function IncomeExpense({
  filters,
  months,
  rangeLabel,
}: {
  filters: ReflectFilters;
  months: string[];
  rangeLabel: string;
}) {
  const { t } = useTranslation();
  const animation = useRechartsAnimation();
  const axisMoney = useAxisMoney();
  const rows = useCategoryRows(filters);
  const { categories } = useCategoryMeta();

  if (!rows) {
    return (
      <ChartCard title={t('Income vs expense')} subtitle={rangeLabel}>
        <ChartMessage>
          <Trans>Loading…</Trans>
        </ChartMessage>
      </ChartCard>
    );
  }

  const totals = buildMonthTotals(rows, categories, months);
  const income = totals.reduce((sum, entry) => sum + entry.income, 0);
  const expense = totals.reduce((sum, entry) => sum + entry.expense, 0);
  const net = income - expense;
  const savingsRate = income > 0 ? Math.round((net / income) * 100) : null;

  return (
    <>
      <ChartCard title={t('Income vs expense')} subtitle={rangeLabel}>
        <div style={{ height: 360 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={totals}
              barGap={4}
              margin={{ top: 10, right: 8, left: 8, bottom: 0 }}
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
                width={80}
              />
              <ReferenceLine y={0} stroke={gw.tileHover} />
              <Tooltip
                cursor={{ fill: gw.surfaceRaised }}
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
                        {
                          label: t('Net'),
                          value: entry.net,
                          color: gw.gold,
                        },
                      ]}
                    />
                  );
                }}
              />
              <Bar
                dataKey="income"
                fill={gw.green}
                radius={[6, 6, 0, 0]}
                maxBarSize={36}
                {...animation}
              />
              <Bar
                dataKey="expense"
                fill={gw.red}
                radius={[6, 6, 0, 0]}
                maxBarSize={36}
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
        <Legend
          items={[
            { label: t('Income'), color: gw.green, kind: 'box' },
            { label: t('Expenses'), color: gw.red, kind: 'box' },
            { label: t('Net'), color: gw.gold, kind: 'line' },
          ]}
        />
      </ChartCard>

      <SummaryCard>
        <Stat
          label={t('Net income')}
          value={
            <>
              {net > 0 ? '+' : ''}
              <Money value={net} />
            </>
          }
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
      </SummaryCard>
    </>
  );
}

export function AgeOfMoney({
  filters,
  rangeLabel,
}: {
  filters: ReflectFilters;
  rangeLabel: string;
}) {
  const { t } = useTranslation();
  const animation = useRechartsAnimation();
  const data = useAgeOfMoney(filters);

  if (!data) {
    return (
      <ChartCard title={t('Age of money')} subtitle={rangeLabel}>
        <ChartMessage>
          <Trans>Loading…</Trans>
        </ChartMessage>
      </ChartCard>
    );
  }

  const age = data.currentAge;
  const trendText =
    data.trend === 'up'
      ? t('Going up: your money is lasting longer.')
      : data.trend === 'down'
        ? t('Going down: money is spent sooner after it arrives.')
        : t('Holding steady.');

  return (
    <>
      <ChartCard title={t('Age of money')} subtitle={rangeLabel}>
        {data.graphData.length === 0 ? (
          <ChartMessage>
            <Trans>Not enough history yet.</Trans>
          </ChartMessage>
        ) : (
          <div style={{ height: 360 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={data.graphData}
                margin={{ top: 10, right: 8, left: 8, bottom: 0 }}
              >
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
                  width={56}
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
                        <div style={{ fontWeight: 800 }}>{point.date}</div>
                        <div style={{ color: gw.muted }}>
                          {t('{{count}} days', {
                            count: Math.round(point.ageOfMoney),
                          })}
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
      </ChartCard>

      <SummaryCard>
        <Stat
          label={t('Age of money')}
          value={
            age == null ? '—' : t('{{count}} days', { count: Math.round(age) })
          }
          size="big"
          tone="gold"
          note={age == null ? undefined : trendText}
        />
        <p
          style={{ margin: 0, color: gw.muted, fontSize: 13, lineHeight: 1.5 }}
        >
          <Trans>
            How many days pass, on average, between money arriving and being
            spent. Higher means you are living on older money, which gives you
            more breathing room.
          </Trans>
        </p>
        {data.insufficientData && (
          <p style={{ margin: 0, color: gw.muted, fontSize: 13 }}>
            <Trans>
              Some spending happened before enough income was recorded, so early
              months may read low.
            </Trans>
          </p>
        )}
      </SummaryCard>
    </>
  );
}
