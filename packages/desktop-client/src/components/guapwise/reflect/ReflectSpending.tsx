import { useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { css } from '@emotion/css';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { splitEmoji } from '#components/guapwise/planUtils';
import { gw, gwChart } from '#components/guapwise/tokens';
import { useRechartsAnimation } from '#components/reports/chart-theme';

import { average, buildBreakdown, buildMonthTotals } from './reflectData';
import type { BreakdownItem } from './reflectData';
import {
  axisTick,
  ChartCard,
  ChartMessage,
  LegendRow,
  longMonth,
  Money,
  shortMonth,
  Stat,
  SummaryCard,
  TooltipBox,
  useAxisMoney,
} from './ReflectParts';
import { useCategoryMeta, useCategoryRows } from './useReflectData';
import type { ReflectFilters } from './useReflectData';

const MAX_SLICES = 8;

function displayName(name: string) {
  const { emoji, label } = splitEmoji(name);
  return emoji ? `${emoji} ${label}` : label;
}

/** Keeps the biggest slices and folds the rest into one "Other" slice. */
function topSlices(items: BreakdownItem[], otherLabel: string) {
  if (items.length <= MAX_SLICES) return items;
  const head = items.slice(0, MAX_SLICES - 1);
  const rest = items.slice(MAX_SLICES - 1);
  const total = rest.reduce((sum, item) => sum + item.total, 0);
  const share = rest.reduce((sum, item) => sum + item.share, 0);
  return [...head, { id: 'other', name: otherLabel, total, share }];
}

export function SpendingBreakdown({
  filters,
  rangeLabel,
}: {
  filters: ReflectFilters;
  rangeLabel: string;
}) {
  const { t } = useTranslation();
  const animation = useRechartsAnimation();
  const rows = useCategoryRows(filters);
  const { categories, groups } = useCategoryMeta();
  const [groupId, setGroupId] = useState<string | null>(null);

  if (!rows) {
    return (
      <ChartCard title={t('Spending breakdown')} subtitle={rangeLabel}>
        <ChartMessage>
          <Trans>Loading…</Trans>
        </ChartMessage>
      </ChartCard>
    );
  }

  const breakdown = buildBreakdown(rows, categories, groups);
  // With a single group, its categories are the interesting part.
  const isSingleGroup = breakdown.groups.length === 1;
  const openGroup = isSingleGroup
    ? breakdown.groups[0]
    : breakdown.groups.find(group => group.id === groupId);
  const items = openGroup ? openGroup.categories : breakdown.groups;
  const slices = topSlices(items, t('Everything else'));
  const shownTotal = openGroup ? openGroup.total : breakdown.total;
  const colorOf = (index: number, id: string) =>
    id === 'other' ? gwChart[gwChart.length - 1] : gwChart[index % 9];

  return (
    <>
      <ChartCard
        title={
          openGroup ? displayName(openGroup.name) : t('Spending breakdown')
        }
        subtitle={rangeLabel}
        action={
          openGroup &&
          !isSingleGroup && (
            <BackButton onPress={() => setGroupId(null)}>
              <Trans>All groups</Trans>
            </BackButton>
          )
        }
      >
        {slices.length === 0 ? (
          <ChartMessage>
            <Trans>No spending in these dates.</Trans>
          </ChartMessage>
        ) : (
          <div style={{ position: 'relative', height: 360 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="total"
                  nameKey="name"
                  innerRadius="62%"
                  outerRadius="92%"
                  startAngle={90}
                  endAngle={-270}
                  paddingAngle={slices.length > 1 ? 1.5 : 0}
                  stroke={gw.surface}
                  strokeWidth={2}
                  {...animation}
                  onClick={(_, index) => {
                    const slice = slices[index];
                    if (!openGroup && slice && slice.id !== 'other') {
                      setGroupId(slice.id);
                    }
                  }}
                  style={{ cursor: openGroup ? 'default' : 'pointer' }}
                >
                  {slices.map((slice, index) => (
                    <Cell key={slice.id} fill={colorOf(index, slice.id)} />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    const item = payload?.[0]?.payload as
                      | BreakdownItem
                      | undefined;
                    if (!active || !item) return null;
                    return (
                      <TooltipBox
                        title={displayName(item.name)}
                        rows={[
                          {
                            label: t('{{percent}}% of spending', {
                              percent: Math.round(item.share * 100),
                            }),
                            value: item.total,
                          },
                        ]}
                      />
                    );
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'grid',
                placeItems: 'center',
                pointerEvents: 'none',
              }}
            >
              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: 0.6,
                    textTransform: 'uppercase',
                    color: gw.muted,
                  }}
                >
                  <Trans>Total spending</Trans>
                </div>
                <div style={{ fontSize: 24, fontWeight: 800 }}>
                  <Money value={shownTotal} />
                </div>
              </div>
            </div>
          </div>
        )}
      </ChartCard>

      <SummaryCard>
        <Stat
          label={openGroup ? displayName(openGroup.name) : t('Total spending')}
          value={<Money value={shownTotal} />}
          size="big"
          note={
            isSingleGroup
              ? undefined
              : openGroup
                ? t('{{percent}}% of all spending', {
                    percent: Math.round(openGroup.share * 100),
                  })
                : t('Click a group to see its categories.')
          }
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {slices.map((item, index) => (
            <LegendRow
              key={item.id}
              color={colorOf(index, item.id)}
              name={displayName(item.name)}
              value={item.total}
              share={item.share}
              onPress={
                openGroup || item.id === 'other'
                  ? undefined
                  : () => setGroupId(item.id)
              }
            />
          ))}
        </div>
      </SummaryCard>
    </>
  );
}

export function SpendingTrends({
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
  const { categories, groups } = useCategoryMeta();

  if (!rows) {
    return (
      <ChartCard title={t('Spending trends')} subtitle={rangeLabel}>
        <ChartMessage>
          <Trans>Loading…</Trans>
        </ChartMessage>
      </ChartCard>
    );
  }

  const totals = buildMonthTotals(rows, categories, months);
  const data = totals.map(entry => ({
    month: entry.month,
    spending: Math.max(0, entry.expense),
  }));
  const total = data.reduce((sum, entry) => sum + entry.spending, 0);
  const monthlyAverage = average(data.map(entry => entry.spending));
  const top = buildBreakdown(rows, categories, groups).groups.slice(0, 5);
  const highest = data.reduce<(typeof data)[number] | null>(
    (best, entry) => (!best || entry.spending > best.spending ? entry : best),
    null,
  );

  return (
    <>
      <ChartCard title={t('Spending trends')} subtitle={rangeLabel}>
        {total === 0 ? (
          <ChartMessage>
            <Trans>No spending in these dates.</Trans>
          </ChartMessage>
        ) : (
          <div style={{ height: 360 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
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
                <Tooltip
                  cursor={{ fill: gw.surfaceRaised }}
                  content={({ active, payload }) => {
                    const entry = payload?.[0]?.payload as
                      | (typeof data)[number]
                      | undefined;
                    if (!active || !entry) return null;
                    return (
                      <TooltipBox
                        title={longMonth(entry.month)}
                        rows={[
                          {
                            label: t('Spending'),
                            value: entry.spending,
                            color: gw.gold,
                          },
                          {
                            label: t('Monthly average'),
                            value: monthlyAverage,
                          },
                        ]}
                      />
                    );
                  }}
                />
                <Bar
                  dataKey="spending"
                  fill={gw.gold}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={56}
                  {...animation}
                />
                {data.length > 1 && (
                  <ReferenceLine
                    y={monthlyAverage}
                    stroke={gw.lilac}
                    strokeDasharray="6 4"
                    strokeWidth={1.5}
                  />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        {data.length > 1 && total > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              color: gw.muted,
              fontSize: 13,
            }}
          >
            <span
              style={{
                width: 18,
                borderTop: `2px dashed ${gw.lilac}`,
              }}
            />
            <Trans>Monthly average</Trans>
          </div>
        )}
      </ChartCard>

      <SummaryCard>
        <Stat
          label={t('Total spending')}
          value={<Money value={total} />}
          size="big"
        />
        <Stat
          label={t('Monthly average')}
          value={<Money value={monthlyAverage} />}
        />
        {highest && highest.spending > 0 && data.length > 1 && (
          <Stat
            label={t('Highest month')}
            value={<Money value={highest.spending} />}
            note={longMonth(highest.month)}
          />
        )}
        {top.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: 0.6,
                textTransform: 'uppercase',
                color: gw.muted,
                marginBottom: 4,
              }}
            >
              <Trans>Biggest groups</Trans>
            </span>
            {top.map((group, index) => (
              <LegendRow
                key={group.id}
                color={gwChart[index]}
                name={displayName(group.name)}
                value={group.total}
                share={group.share}
              />
            ))}
          </div>
        )}
      </SummaryCard>
    </>
  );
}

function BackButton({
  onPress,
  children,
}: {
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={css({
        minHeight: 32,
        padding: '4px 12px',
        borderRadius: 999,
        border: `1px solid ${gw.line}`,
        background: gw.surfaceRaised,
        color: gw.text,
        font: 'inherit',
        fontSize: 13,
        fontWeight: 700,
        cursor: 'pointer',
        '&:hover': { borderColor: gw.gold },
      })}
    >
      ← {children}
    </button>
  );
}
