import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import * as monthUtils from '@actual-app/core/shared/months';
import * as d from 'date-fns';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PieLabelRenderProps } from 'recharts';

import { splitEmoji } from '#components/guapwise/planUtils';
import { gw, gwChart } from '#components/guapwise/tokens';
import { useRechartsAnimation } from '#components/reports/chart-theme';
import { useFormat } from '#hooks/useFormat';
import { usePrivacyMode } from '#hooks/usePrivacyMode';

import {
  average,
  baselineMonths,
  buildBreakdown,
  buildCategoryAverages,
  buildGroupMonths,
  buildInflowCategories,
} from './reflectData';
import type { BreakdownItem } from './reflectData';
import {
  axisTick,
  Card,
  ChartMessage,
  LegendChips,
  longMonth,
  Money,
  Row,
  Segmented,
  shortMonth,
  Stat,
  StatGrid,
  StatRow,
  TooltipBox,
  useAxisMoney,
  useChartSize,
} from './ReflectParts';
import { ReflectTable } from './ReflectTable';
import {
  useCategoryCounts,
  useCategoryFlowRows,
  useCategoryMeta,
  useCategoryRows,
  useEarliestMonth,
  useLargestOutflows,
} from './useReflectData';
import type { ReflectFilters } from './useReflectData';

/** Slices smaller than this get no label beside the donut. */
const LABEL_MIN_SHARE = 0.05;

function displayName(name: string) {
  const { emoji, label } = splitEmoji(name);
  return emoji ? `${emoji} ${label}` : label;
}

/** Colour for the nth item; the last palette colour is kept for "other". */
export function seriesColor(index: number) {
  return gwChart[index % (gwChart.length - 1)];
}

function percentText(share: number) {
  const percent = share * 100;
  return percent > 0 && percent < 1 ? '<1%' : `${Math.round(percent)}%`;
}

/** Days from the start of the range to its end, or to today if sooner. */
function daysInRange(start: string, end: string) {
  const first = monthUtils.firstDayOfMonth(start);
  const lastOfRange = monthUtils.lastDayOfMonth(end);
  const today = monthUtils.currentDay();
  const last = lastOfRange < today ? lastOfRange : today;
  return Math.max(
    1,
    d.differenceInCalendarDays(d.parseISO(last), d.parseISO(first)) + 1,
  );
}

function Loading({ title }: { title: string }) {
  return (
    <Card>
      <ChartMessage>
        <span aria-label={title}>
          <Trans>Loading…</Trans>
        </span>
      </ChartMessage>
    </Card>
  );
}

export function SpendingBreakdown({
  filters,
  months,
}: {
  filters: ReflectFilters;
  months: string[];
  rangeLabel: string;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const isPrivate = usePrivacyMode();
  const rows = useCategoryRows(filters);
  const counts = useCategoryCounts(filters);
  const outflows = useLargestOutflows(filters);
  const { categories, groups } = useCategoryMeta();
  const [mode, setMode] = useState<'categories' | 'groups'>('categories');
  const [hovered, setHovered] = useState<number | null>(null);
  // Names around the ring need room beside it; the list has them too.
  const [chartWidth, setChartWidth] = useState(0);
  const hasNames = chartWidth >= 520;
  const { isNarrowWidth } = useResponsive();

  if (!rows) return <Loading title={t('Where it went')} />;

  const breakdown = buildBreakdown(rows, categories, groups);
  const total = breakdown.total;
  const items: BreakdownItem[] =
    mode === 'groups'
      ? breakdown.groups
      : breakdown.groups
          .flatMap(group => group.categories)
          .map(item => ({ ...item, share: total ? item.total / total : 0 }))
          .sort((a, b) => b.total - a.total);
  const active = hovered != null ? items[hovered] : undefined;
  const moneyText = (value: number) =>
    isPrivate ? '•••' : format(value, 'financial');

  const renderLabel = (props: PieLabelRenderProps) => {
    const index = Number(props.index);
    const item = items[index];
    if (!item || item.share < LABEL_MIN_SHARE) return null;
    const cx = Number(props.cx);
    const cy = Number(props.cy);
    const radius = Number(props.outerRadius) + 26;
    const angle = (-Number(props.midAngle ?? 0) * Math.PI) / 180;
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);
    const anchor = Math.abs(x - cx) < 8 ? 'middle' : x > cx ? 'start' : 'end';
    return (
      <text x={x} y={y - 6} textAnchor={anchor} style={{ fontSize: 13 }}>
        <tspan x={x} fill={gw.text} fontWeight={700}>
          {displayName(item.name)}
        </tspan>
        <tspan x={x} dy="1.35em" fill={gw.muted}>
          {moneyText(item.total)} ({percentText(item.share)})
        </tspan>
      </text>
    );
  };

  // Stats under the chart.
  const monthlyAverage = Math.round(total / Math.max(1, months.length));
  const dailyAverage = Math.round(
    total / daysInRange(months[0], months[months.length - 1]),
  );
  const frequent = (counts ?? [])
    .filter(row => {
      const meta = categories.get(row.category);
      return meta && !meta.isIncome;
    })
    .sort((a, b) => b.count - a.count)[0];
  const largest = (outflows ?? []).find(row => {
    const meta = row.category ? categories.get(row.category) : undefined;
    return meta && !meta.isIncome;
  });
  const inflow = buildInflowCategories(rows, categories);

  return (
    <>
      <Row>
        <Card grow={2}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            {/* On a phone the total stands inside the ring. */}
            {(!isNarrowWidth || items.length === 0) && (
              <Stat
                label={t('Total spending')}
                value={<Money value={total} />}
                size="big"
              />
            )}
            <Segmented
              label={t('Show by')}
              value={mode}
              options={[
                ['categories', t('Categories')],
                ['groups', t('Groups')],
              ]}
              onChange={value => {
                setHovered(null);
                setMode(value);
              }}
            />
          </div>
          {items.length === 0 ? (
            <ChartMessage>
              <Trans>No spending in these dates.</Trans>
            </ChartMessage>
          ) : (
            <div
              style={{
                position: 'relative',
                height: isNarrowWidth ? 270 : hasNames ? 520 : 320,
              }}
            >
              <ResponsiveContainer
                width="100%"
                height="100%"
                onResize={width => setChartWidth(width)}
              >
                <PieChart
                  margin={
                    isNarrowWidth || !hasNames
                      ? { top: 10, right: 10, bottom: 10, left: 10 }
                      : { top: 50, right: 150, bottom: 50, left: 150 }
                  }
                >
                  <Pie
                    data={items}
                    dataKey="total"
                    nameKey="name"
                    innerRadius="60%"
                    outerRadius="100%"
                    startAngle={90}
                    endAngle={-270}
                    paddingAngle={items.length > 1 ? 1.2 : 0}
                    stroke={gw.surface}
                    strokeWidth={2}
                    // On a phone the names go in a list under the ring.
                    label={isNarrowWidth || !hasNames ? false : renderLabel}
                    labelLine={false}
                    // Animating would hide the labels on every hover.
                    isAnimationActive={false}
                    onMouseEnter={(_, index) => setHovered(index)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={(_, index) =>
                      setHovered(current => (current === index ? null : index))
                    }
                  >
                    {items.map((item, index) => (
                      <Cell
                        key={item.id}
                        fill={seriesColor(index)}
                        fillOpacity={
                          hovered == null || hovered === index ? 1 : 0.35
                        }
                      />
                    ))}
                  </Pie>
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
                <div style={{ textAlign: 'center', maxWidth: 200 }}>
                  <div style={{ fontSize: 13, color: gw.muted }}>
                    {active ? displayName(active.name) : t('Total spending')}
                  </div>
                  <div style={{ fontSize: 26, fontWeight: 700 }}>
                    <Money value={active ? active.total : total} />
                  </div>
                  {active && (
                    <div style={{ fontSize: 13, color: gw.muted }}>
                      {percentText(active.share)}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </Card>

        <Card grow={1} padding={0}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              padding: isNarrowWidth ? '16px 18px 10px' : '20px 24px 14px',
              borderBottom: isNarrowWidth ? 0 : `1px solid ${gw.line}`,
              fontSize: 13,
              fontWeight: 600,
              color: gw.muted,
            }}
          >
            <span>{mode === 'groups' ? t('Groups') : t('Categories')}</span>
            <span>
              <Trans>Total spending</Trans>
            </span>
          </div>
          <div
            style={{
              padding: isNarrowWidth ? '0 6px 10px' : '4px 12px 16px',
              display: 'flex',
              flexDirection: 'column',
            }}
            onMouseLeave={() => setHovered(null)}
          >
            {items.map((item, index) => (
              <div
                key={item.id}
                onMouseEnter={() => setHovered(index)}
                style={{
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: hovered === index ? gw.surfaceRaised : undefined,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 12,
                    fontSize: 14,
                    fontWeight: 600,
                  }}
                >
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {displayName(item.name)}
                  </span>
                  <Money value={item.total} />
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    marginTop: 5,
                  }}
                >
                  <span
                    style={{
                      height: 12,
                      width: `${Math.max(item.share * 75, 0.6)}%`,
                      borderRadius: 3,
                      background: seriesColor(index),
                    }}
                  />
                  <span style={{ fontSize: 12, color: gw.muted }}>
                    {percentText(item.share)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </Row>

      <Row>
        <Card grow={2}>
          <StatGrid>
            <Stat
              label={t('Average monthly spending')}
              value={<Money value={monthlyAverage} />}
              size="small"
            />
            <Stat
              label={t('Average daily spending')}
              value={<Money value={dailyAverage} />}
              size="small"
            />
            <Stat
              label={t('Most frequent category')}
              value={
                frequent
                  ? displayName(categories.get(frequent.category)?.name ?? '')
                  : '—'
              }
              size="small"
              note={
                frequent
                  ? frequent.count === 1
                    ? t('1 transaction')
                    : t('{{number}} transactions', { number: frequent.count })
                  : undefined
              }
            />
            <Stat
              label={t('Largest outflow')}
              value={
                largest
                  ? largest.payeeName ||
                    largest.importedPayee ||
                    largest.notes ||
                    t('No payee')
                  : '—'
              }
              size="small"
              note={largest ? <Money value={-largest.amount} /> : undefined}
            />
          </StatGrid>
        </Card>
        {(!isNarrowWidth || inflow.items.length > 0) && (
          <Card grow={1} padding={0}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: isNarrowWidth ? '16px 18px 10px' : '20px 24px 14px',
                borderBottom: isNarrowWidth ? 0 : `1px solid ${gw.line}`,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <span
                style={{ color: gw.muted }}
                title={t(
                  'Categories where refunds or money in were bigger than spending. They are left out of the chart.',
                )}
              >
                <Trans>Positive inflow categories</Trans>
              </span>
              <span style={{ color: gw.green }}>
                +<Money value={inflow.total} />
              </span>
            </div>
            <div
              style={{
                padding: isNarrowWidth ? '0 18px 14px' : '6px 24px 18px',
              }}
            >
              {inflow.items.length === 0 ? (
                <div
                  style={{ padding: '8px 0', color: gw.muted, fontSize: 13 }}
                >
                  <Trans>None in these dates.</Trans>
                </div>
              ) : (
                inflow.items.map(item => (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '8px 0',
                      fontSize: 14,
                      fontWeight: 600,
                    }}
                  >
                    <span>{displayName(item.name)}</span>
                    <span style={{ color: gw.green }}>
                      +<Money value={item.total} />
                    </span>
                  </div>
                ))
              )}
            </div>
          </Card>
        )}
      </Row>

      <CategoryAverages filters={filters} months={months} />
    </>
  );
}

/**
 * Each category's spending in the range, per month on average, and how
 * that compares with the 12 months before. "In and out" shows money out
 * and money in apart, so refunds don't hide spending.
 */
function CategoryAverages({
  filters,
  months,
}: {
  filters: ReflectFilters;
  months: string[];
}) {
  const { t } = useTranslation();
  const { categories } = useCategoryMeta();
  const earliestMonth = useEarliestMonth();
  const [view, setView] = useState<'net' | 'in-and-out'>('net');
  const before = baselineMonths(filters.start, earliestMonth);
  const flows = useCategoryFlowRows(filters);
  const usualFlows = useCategoryFlowRows(
    before.length > 0
      ? { ...filters, start: before[0], end: before[before.length - 1] }
      : filters,
  );
  const isInAndOut = view === 'in-and-out';

  const rows =
    flows && usualFlows
      ? buildCategoryAverages({
          outRows: flows.out,
          inRows: flows.in,
          baselineOut: usualFlows.out,
          baselineIn: usualFlows.in,
          months: months.length,
          baseline: before,
          categories,
          isInAndOut,
        })
      : null;

  const headers = isInAndOut
    ? [
        t('Category'),
        t('Money out'),
        t('Money in'),
        t('Per month on average'),
        t('vs average'),
      ]
    : [t('Category'), t('Spent'), t('Per month on average'), t('vs average')];

  return (
    <Card padding={8}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
          padding: '12px 14px 4px',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <strong style={{ fontSize: 15 }}>
            <Trans>Per category</Trans>
          </strong>
          <span style={{ fontSize: 13, color: gw.muted }}>
            {before.length > 0
              ? t(
                  '"vs average" compares each month here with the {{count}} months before (from when the category started).',
                  { count: before.length },
                )
              : t('No earlier months to compare with yet.')}
          </span>
        </div>
        <Segmented
          label={t('Count refunds')}
          value={view}
          onChange={setView}
          options={[
            ['net', t('Net')],
            ['in-and-out', t('In and out')],
          ]}
        />
      </div>
      {!rows ? (
        <ChartMessage>
          <Trans>Loading…</Trans>
        </ChartMessage>
      ) : rows.length === 0 ? (
        <ChartMessage>
          <Trans>No spending in these dates.</Trans>
        </ChartMessage>
      ) : (
        <ReflectTable
          headers={headers}
          phone={
            isInAndOut
              ? { main: 0, under: 3, notes: [1, 2] }
              : { main: 0, under: 2, notes: [1] }
          }
          lines={rows.map(row => ({
            key: row.id,
            kind: 'flat' as const,
            label: <strong>{displayName(row.name)}</strong>,
            cells: [
              ...(isInAndOut
                ? [
                    <Money key="out" value={row.out} />,
                    <span key="in" style={{ color: gw.green }}>
                      {row.in > 0 ? (
                        <>
                          +<Money value={row.in} />
                        </>
                      ) : (
                        '—'
                      )}
                    </span>,
                  ]
                : [<Money key="spent" value={row.spent} />]),
              <Money key="avg" value={row.perMonth} />,
              <Change key="change" change={row.change} />,
            ],
          }))}
        />
      )}
    </Card>
  );
}

/** ▲ 18% (more than usual, coral) or ▼ 9% (less, green). */
function Change({ change }: { change: number | null }) {
  const { t } = useTranslation();
  if (change == null) {
    return (
      <span
        style={{ color: gw.muted }}
        title={t('Nothing spent here in the months before')}
      >
        —
      </span>
    );
  }
  const percent = Math.round(change * 100);
  if (percent === 0) {
    return (
      <span style={{ color: gw.muted }}>
        <Trans>Same</Trans>
      </span>
    );
  }
  return (
    <span style={{ color: percent > 0 ? gw.red : gw.green, fontWeight: 600 }}>
      {percent > 0 ? '▲' : '▼'} {Math.abs(percent)}%
    </span>
  );
}

export function SpendingTrends({
  filters,
  months,
}: {
  filters: ReflectFilters;
  months: string[];
  rangeLabel: string;
}) {
  const { t } = useTranslation();
  const animation = useRechartsAnimation();
  const chart = useChartSize(420);
  const axisMoney = useAxisMoney();
  const rows = useCategoryRows(filters);
  const { categories, groups } = useCategoryMeta();
  const [hoveredGroup, setHoveredGroup] = useState<string | null>(null);

  if (!rows) return <Loading title={t('Spending over time')} />;

  const { data, groupIds } = buildGroupMonths(rows, categories, months);
  const total = data.reduce((sum, entry) => sum + entry.total, 0);
  const monthlyAverage = average(data.map(entry => entry.total));
  const groupName = (id: string) => displayName(groups.get(id)?.name ?? '');
  const colorOf = (id: string) => seriesColor(groupIds.indexOf(id));

  return (
    <>
      <Card>
        <StatRow>
          <Stat
            label={t('Average monthly spending')}
            value={<Money value={monthlyAverage} />}
            size="big"
          />
          <Stat label={t('Total spending')} value={<Money value={total} />} />
        </StatRow>
        {total === 0 ? (
          <ChartMessage>
            <Trans>No spending in these dates.</Trans>
          </ChartMessage>
        ) : (
          <div style={{ height: chart.height }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={data}
                margin={chart.margin}
                onMouseLeave={() => setHoveredGroup(null)}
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
                <Tooltip
                  cursor={{ fill: gw.surfaceRaised, fillOpacity: 0.5 }}
                  content={({ active, payload }) => {
                    const entry = payload?.[0]?.payload as
                      | (typeof data)[number]
                      | undefined;
                    if (!active || !entry) return null;
                    const monthTotal = entry.total;
                    const shown = hoveredGroup
                      ? [hoveredGroup]
                      : groupIds.filter(id => Number(entry[id] ?? 0) > 0);
                    return (
                      <TooltipBox
                        title={longMonth(entry.month)}
                        rows={[
                          ...shown.map(id => {
                            const value = Number(entry[id] ?? 0);
                            return {
                              label: `${groupName(id)} · ${percentText(monthTotal ? value / monthTotal : 0)}`,
                              value,
                              color: colorOf(id),
                            };
                          }),
                          { label: t('Month total'), value: monthTotal },
                        ]}
                      />
                    );
                  }}
                />
                {groupIds.map(id => (
                  <Bar
                    key={id}
                    dataKey={id}
                    stackId="spending"
                    fill={colorOf(id)}
                    fillOpacity={
                      hoveredGroup == null || hoveredGroup === id ? 1 : 0.4
                    }
                    maxBarSize={110}
                    onMouseEnter={() => setHoveredGroup(id)}
                    onMouseLeave={() => setHoveredGroup(null)}
                    {...animation}
                  />
                ))}
                <Line
                  type="linear"
                  dataKey="total"
                  stroke={gw.text}
                  strokeOpacity={0.7}
                  strokeWidth={1.5}
                  dot={{
                    r: 4,
                    fill: gw.surface,
                    stroke: gw.text,
                    strokeWidth: 2,
                  }}
                  activeDot={false}
                  {...animation}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
        <LegendChips
          items={[
            ...groupIds.map(id => ({
              label: groupName(id),
              color: colorOf(id),
            })),
            { label: t('Month total'), color: gw.text, kind: 'line' as const },
          ]}
        />
      </Card>

      <Card padding={8}>
        <ReflectTable
          headers={[t('Month'), t('Total spending'), t('Compared to average')]}
          phone={{ main: 0, under: 1 }}
          lines={[...data].reverse().map(entry => {
            const diff = entry.total - monthlyAverage;
            const share = monthlyAverage ? Math.abs(diff) / monthlyAverage : 0;
            return {
              key: entry.month,
              kind: 'flat' as const,
              label: <strong>{longMonth(entry.month)}</strong>,
              cells: [
                <Money key="total" value={entry.total} />,
                <span
                  key="diff"
                  style={{
                    color: diff > 0 ? gw.red : diff < 0 ? gw.green : gw.muted,
                  }}
                >
                  {diff > 0 ? '↑ +' : diff < 0 ? '↓ ' : ''}
                  <Money value={diff} /> ({(share * 100).toFixed(1)}%)
                </span>,
              ],
            };
          })}
        />
      </Card>
    </>
  );
}
