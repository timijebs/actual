import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';

import {
  chipRow,
  IconButton,
  PAGE_SIDE,
  PhoneChip,
} from '#components/guapwise/phone/ui';
import { gw } from '#components/guapwise/tokens';
import { useSidebarOnOpen } from '#components/guapwise/useSidebarOnOpen';
import { MOBILE_NAV_SPACE } from '#components/mobile/MobileNavTabs';
import { MobileHeaderInSlot } from '#components/Page';
import { useAccounts } from '#hooks/useAccounts';

import {
  isReflectTab,
  monthsWithData,
  readRangeChoice,
  REFLECT_TABS,
  resolveRange,
} from './reflectData';
import type { RangeChoice, ReflectTab } from './reflectData';
import {
  AccountsFilter,
  CategoriesFilter,
  DateStepper,
  rangeText,
} from './ReflectFilters';
import { AgeOfMoney, IncomeExpense, NetWorth } from './ReflectMoney';
import { Outlook, OutlookMonths, useOutlookMonths } from './ReflectOutlook';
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
  const { isNarrowWidth } = useResponsive();
  const [params, setParams] = useSearchParams();
  const earliestMonth = useEarliestMonth();
  const { data: accounts = [] } = useAccounts();
  const { grouped } = useCategoryMeta();
  const [accountIds, setAccountIds] = useState<string[] | null>(null);
  // Pins or hides the sidebar on opening, as chosen in Settings.
  useSidebarOnOpen('insights');
  const [categoryIds, setCategoryIds] = useState<string[] | null>(null);
  const [outlookMonths, setOutlookMonths] = useOutlookMonths();
  const [isFiltering, setIsFiltering] = useState(false);

  const tabParam = params.get('tab');
  const tab: ReflectTab = isReflectTab(tabParam) ? tabParam : 'breakdown';
  const currentMonth = monthUtils.currentMonth();
  const isFiltered =
    accountIds != null ||
    (categoryIds != null && USES_CATEGORIES.includes(tab));

  const setTab = (id: ReflectTab) => {
    const next = new URLSearchParams(params);
    next.set('tab', id);
    setParams(next, { replace: true });
  };

  // One range for every tab, remembered between visits.
  const [rangeChoice, setRangeChoice] = useRangeChoice();
  const range = resolveRange(rangeChoice, currentMonth, earliestMonth);
  const { start, end } = monthsWithData(range, earliestMonth);
  const months = monthUtils.rangeInclusive(start, end);
  const rangeLabel = rangeText(start, end);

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
    breakdown: t('Where it went'),
    trends: t('Spending over time'),
    'net-worth': t('Net worth'),
    'income-expense': t('Money in and out'),
    'age-of-money': t('Buffer days'),
    outlook: t('Outlook'),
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
      <MobileHeaderInSlot title={t('Insights')} />
      <main
        style={{
          boxSizing: 'border-box',
          // On a phone: tighter sides, and room under for the bottom bar.
          padding: isNarrowWidth
            ? `4px ${PAGE_SIDE}px calc(24px + ${MOBILE_NAV_SPACE})`
            : '28px 28px 40px',
          display: 'flex',
          flexDirection: 'column',
          gap: isNarrowWidth ? 14 : 18,
          minWidth: 0,
        }}
      >
        {isNarrowWidth ? (
          <PhoneTabs value={tab} labels={tabLabels} onChange={setTab} />
        ) : (
          <div
            role="tablist"
            data-guide="insights-tabs"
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
                  data-guide={`insights-${id}`}
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setTab(id)}
                  className={css({
                    position: 'relative',
                    padding: '10px 14px 12px',
                    border: 0,
                    background: 'transparent',
                    color: isSelected ? gw.gold : gw.muted,
                    font: 'inherit',
                    fontSize: 14,
                    fontWeight: 600,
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
        )}

        {!isNarrowWidth && (
          <h1
            style={{
              margin: '6px 0 0',
              fontSize: 26,
              fontWeight: 700,
              letterSpacing: '-0.02em',
            }}
          >
            {tabLabels[tab]}
          </h1>
        )}

        <div
          role="group"
          aria-label={t('Filters')}
          style={{
            display: 'flex',
            gap: isNarrowWidth ? 6 : 8,
            flexWrap: 'wrap',
          }}
        >
          {tab === 'outlook' ? (
            <OutlookMonths months={outlookMonths} onChange={setOutlookMonths} />
          ) : (
            <DateStepper
              choice={rangeChoice}
              start={range.start}
              end={range.end}
              currentMonth={currentMonth}
              earliestMonth={earliestMonth}
              onChange={setRangeChoice}
            />
          )}
          {isNarrowWidth && (
            <IconButton
              icon="filter"
              label={t('Choose categories and accounts')}
              aria-expanded={isFiltering}
              onClick={() => setIsFiltering(!isFiltering)}
              style={{ color: isFiltered ? gw.gold : gw.text }}
            />
          )}
          {(!isNarrowWidth || isFiltering) && (
            <>
              {/* On a phone these go on their own line */}
              {isNarrowWidth && <div style={{ flexBasis: '100%' }} />}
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
            </>
          )}
        </div>

        <div
          role="tabpanel"
          aria-label={tabLabels[tab]}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: isNarrowWidth ? 14 : 20,
          }}
        >
          {tab === 'breakdown' && (
            <SpendingBreakdown
              filters={filters}
              months={months}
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
              incomeCategoryIds={incomeIds}
            />
          )}
          {tab === 'age-of-money' && (
            <AgeOfMoney filters={filters} rangeLabel={rangeLabel} />
          )}
          {tab === 'outlook' && (
            <Outlook accountIds={accountIds} months={outlookMonths} />
          )}
        </div>
      </main>
    </div>
  );
}

/** The reports as chips that scroll sideways, the chosen one in view. */
function PhoneTabs({
  value,
  labels,
  onChange,
}: {
  value: ReflectTab;
  labels: Record<ReflectTab, string>;
  onChange: (tab: ReflectTab) => void;
}) {
  const { t } = useTranslation();
  const chosenRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const chip = chosenRef.current;
    const row = chip?.parentElement;
    if (chip && row) {
      row.scrollLeft =
        chip.offsetLeft - (row.clientWidth - chip.clientWidth) / 2;
    }
  }, [value]);
  return (
    <div
      role="tablist"
      data-guide="insights-tabs"
      aria-label={t('Reports')}
      className={chipRow}
      style={{ position: 'relative' }}
    >
      {REFLECT_TABS.map(id => (
        <div
          key={id}
          role="presentation"
          ref={id === value ? chosenRef : undefined}
        >
          <PhoneChip
            role="tab"
            data-guide={`insights-${id}`}
            aria-selected={id === value}
            isOn={id === value}
            onClick={() => onChange(id)}
          >
            {labels[id]}
          </PhoneChip>
        </div>
      ))}
    </div>
  );
}

const RANGE_KEY = 'guapwise-insights-range';

/** The range Insights shows, saved on this device. */
function useRangeChoice(): [RangeChoice, (choice: RangeChoice) => void] {
  const [choice, setChoice] = useState(() => {
    try {
      return readRangeChoice(window.localStorage.getItem(RANGE_KEY));
    } catch {
      return readRangeChoice(null);
    }
  });
  return [
    choice,
    next => {
      setChoice(next);
      try {
        window.localStorage.setItem(RANGE_KEY, JSON.stringify(next));
      } catch {
        // Not saving the choice is harmless
      }
    },
  ];
}
