import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';

import { gw } from '#components/guapwise/tokens';
import { useAccounts } from '#hooks/useAccounts';

import {
  isReflectTab,
  rangeMonths,
  REFLECT_RANGES,
  REFLECT_TABS,
} from './reflectData';
import type { ReflectRange, ReflectTab } from './reflectData';
import {
  AccountsFilter,
  CategoriesFilter,
  RangeFilter,
} from './ReflectFilters';
import { AgeOfMoney, IncomeExpense, NetWorth } from './ReflectMoney';
import { SpendingBreakdown, SpendingTrends } from './ReflectSpending';
import { useCategoryMeta, useEarliestMonth } from './useReflectData';
import type { ReflectFilters } from './useReflectData';

/** Tabs that only look at spending, so the category filter applies. */
const USES_CATEGORIES: ReflectTab[] = ['breakdown', 'trends', 'income-expense'];

/**
 * GuapWise Reflect: one chart per tab, with the same date, category and
 * account filters across every tab.
 */
export function ReflectPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const earliestMonth = useEarliestMonth();
  const { data: accounts = [] } = useAccounts();
  const { grouped } = useCategoryMeta();
  const [accountIds, setAccountIds] = useState<string[] | null>(null);
  const [categoryIds, setCategoryIds] = useState<string[] | null>(null);

  const tabParam = params.get('tab');
  const tab: ReflectTab = isReflectTab(tabParam) ? tabParam : 'breakdown';
  const rangeParam = params.get('range');
  const range: ReflectRange = (REFLECT_RANGES as string[]).includes(
    rangeParam ?? '',
  )
    ? (rangeParam as ReflectRange)
    : tab === 'breakdown'
      ? 'this-month'
      : 'latest-6';

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    setParams(next, { replace: true });
  };

  const { start, end } = rangeMonths(
    range,
    monthUtils.currentMonth(),
    earliestMonth,
  );
  const months = monthUtils.rangeInclusive(start, end);
  const rangeLabel =
    start === end
      ? monthUtils.format(start, 'MMMM yyyy')
      : `${monthUtils.format(start, 'MMM yyyy')} – ${monthUtils.format(end, 'MMM yyyy')}`;

  const incomeIds = grouped
    .filter(group => group.is_income)
    .flatMap(group => (group.categories ?? []).map(category => category.id));
  const filters: ReflectFilters = {
    start,
    end,
    accountIds,
    categoryIds:
      categoryIds && tab === 'income-expense'
        ? [...categoryIds, ...incomeIds]
        : categoryIds,
  };

  const tabLabels: Record<ReflectTab, string> = {
    breakdown: t('Spending breakdown'),
    trends: t('Spending trends'),
    'net-worth': t('Net worth'),
    'income-expense': t('Income vs expense'),
    'age-of-money': t('Age of money'),
  };

  return (
    <div
      style={{
        flex: 1,
        overflow: 'auto',
        background: gw.page,
        color: gw.text,
        fontFamily: gw.font,
      }}
    >
      <main
        style={{
          boxSizing: 'border-box',
          padding: '40px 28px 40px',
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
          minWidth: 0,
        }}
      >
        <h1
          style={{
            margin: 0,
            fontSize: 26,
            fontWeight: 800,
            letterSpacing: '-0.02em',
          }}
        >
          <Trans>Reflect</Trans>
        </h1>

        <div
          role="tablist"
          aria-label={t('Reports')}
          style={{
            display: 'flex',
            gap: 4,
            borderBottom: `1px solid ${gw.line}`,
            overflowX: 'auto',
          }}
        >
          {REFLECT_TABS.map(id => {
            const isSelected = id === tab;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setParam('tab', id)}
                className={css({
                  position: 'relative',
                  padding: '10px 14px 12px',
                  border: 0,
                  background: 'transparent',
                  color: isSelected ? gw.gold : gw.muted,
                  font: 'inherit',
                  fontSize: 14,
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  '&:hover': { color: isSelected ? gw.gold : gw.text },
                  '&::after': {
                    content: '""',
                    position: 'absolute',
                    left: 10,
                    right: 10,
                    bottom: -1,
                    height: 3,
                    borderRadius: 3,
                    background: isSelected ? gw.gold : 'transparent',
                  },
                })}
              >
                {tabLabels[id]}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label={t('Filters')}
          style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
        >
          <RangeFilter
            value={range}
            onChange={value => setParam('range', value)}
          />
          {USES_CATEGORIES.includes(tab) && (
            <CategoriesFilter
              groups={grouped}
              value={categoryIds}
              onChange={setCategoryIds}
            />
          )}
          <AccountsFilter
            accounts={accounts}
            value={accountIds}
            onChange={setAccountIds}
          />
        </div>

        <div
          role="tabpanel"
          aria-label={tabLabels[tab]}
          style={{
            display: 'flex',
            gap: 20,
            alignItems: 'flex-start',
            flexWrap: 'wrap',
          }}
        >
          {tab === 'breakdown' && (
            <SpendingBreakdown
              key={`${start}-${end}`}
              filters={filters}
              rangeLabel={rangeLabel}
            />
          )}
          {tab === 'trends' && (
            <SpendingTrends
              filters={filters}
              months={months}
              rangeLabel={rangeLabel}
            />
          )}
          {tab === 'net-worth' && (
            <NetWorth
              filters={filters}
              months={months}
              rangeLabel={rangeLabel}
            />
          )}
          {tab === 'income-expense' && (
            <IncomeExpense
              filters={filters}
              months={months}
              rangeLabel={rangeLabel}
            />
          )}
          {tab === 'age-of-money' && (
            <AgeOfMoney filters={filters} rangeLabel={rangeLabel} />
          )}
        </div>
      </main>
    </div>
  );
}
