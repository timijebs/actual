import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

import * as monthUtils from '@actual-app/core/shared/months';
import { useQuery } from '@tanstack/react-query';

import { budgetBoundsQueries, useBudgetActions } from '#budget';
import { Budget } from '#components/budget';
import { prewarmAllMonths } from '#components/budget/util';
import { useCategories } from '#hooks/useCategories';
import { useGlobalPref } from '#hooks/useGlobalPref';
import { useLocalPref } from '#hooks/useLocalPref';
import { useNavigate } from '#hooks/useNavigate';
import { SheetNameProvider } from '#hooks/useSheetName';
import { useSpreadsheet } from '#hooks/useSpreadsheet';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { redo, undo } from '#undo';

import { BackupBanner } from './BackupBanner';
import { BankLinkBanner } from './BankLinkBanner';
import { CarryOverCard } from './CarryOverCard';
import { CategoryPane } from './CategoryPane';
import { ExchangeBanner } from './ExchangeRates';
import { FilterChips } from './FilterChips';
import { DemoCard } from './guides/DemoTour';
import { FirstMonthCard } from './guides/FirstMonthCard';
import { ImportCheckCard } from './ImportCheckCard';
import { InstallBanner } from './InstallBanner';
import { useBudgetNumbers } from './phone/useBudgetNumbers';
import { PlanHeader } from './PlanHeader';
import { PlanTable, PlanToolbar } from './PlanTable';
import { matchesFilter } from './planUtils';
import type { PlanFilter } from './planUtils';
import { SideCards } from './SideCards';
import { AddressBanner } from './sync/AddressBanner';
import { gw, noticesClass, SIDE_PANE_WIDTH } from './tokens';
import { UnassignedCard } from './UnassignedCard';
import { useSidebarOnOpen } from './useSidebarOnOpen';

/**
 * GuapWise's Budget screen, over Actual's envelope budget.
 * Tracking budgets keep Actual's own screen.
 */
export function PlanPage() {
  const [budgetType = 'envelope'] = useSyncedPref('budgetType');
  if (budgetType === 'tracking') {
    return <Budget />;
  }
  return <EnvelopePlan />;
}

function EnvelopePlan() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const spreadsheet = useSpreadsheet();
  const currentMonth = monthUtils.currentMonth();
  const [startMonthPref, setStartMonthPref] = useLocalPref('budget.startMonth');
  const [maxMonthsPref, setMaxMonthsPref] = useGlobalPref('maxMonths');
  const [floatingSidebar, setFloatingSidebar] =
    useGlobalPref('floatingSidebar');
  const pinnedBeforeTwoMonths = useRef(false);
  // Pins or hides the sidebar on opening, as chosen in Settings.
  useSidebarOnOpen('budget');
  const [collapsedPref, setCollapsedPref] = useLocalPref('budget.collapsed');
  const [filter, setFilter] = useState<PlanFilter>('all');
  const [isCompact, setIsCompact] = useState(readCompactView);
  const [selected, setSelected] = useState<string[]>([]);
  // The search opens the Budget with a category picked
  const { key: visit, state: visitState } = useLocation();
  const [seenVisit, setSeenVisit] = useState<string | null>(null);
  if (visit !== seenVisit) {
    setSeenVisit(visit);
    if (typeof visitState?.categoryId === 'string') {
      setSelected([visitState.categoryId]);
      setFilter('all');
    }
  }
  const [activeMonthChoice, setActiveMonthChoice] = useState<string | null>(
    null,
  );
  const [isWarm, setIsWarm] = useState(false);
  // Two-month view: Quick fill can work on both months together.
  const [isBothMonths, setIsBothMonths] = useState(false);
  const { data: bounds } = useQuery(budgetBoundsQueries.bounds());
  const { data: categories } = useCategories();
  const applyBudgetAction = useBudgetActions();

  const monthCount = Math.min(2, Math.max(1, maxMonthsPref || 1));
  const collapsed = collapsedPref ?? [];
  const setGroupOpen = useEffectEvent((id: string) => {
    if (collapsed.includes(id)) {
      setCollapsedPref(collapsed.filter(other => other !== id));
    }
  });

  let month = startMonthPref || currentMonth;
  if (bounds) {
    if (month < bounds.start) month = bounds.start;
    if (month > bounds.end) month = bounds.end;
  }
  const months = monthUtils.rangeInclusive(
    month,
    monthUtils.addMonths(month, monthCount - 1),
  );

  // The month Assign and the side cards work on. With two months shown,
  // it's the one the user last clicked; otherwise today's month if visible.
  const activeMonth =
    activeMonthChoice && months.includes(activeMonthChoice)
      ? activeMonthChoice
      : months.includes(currentMonth)
        ? currentMonth
        : month;

  useEffect(() => {
    if (!bounds) return;
    let isCurrent = true;
    void prewarmAllMonths('envelope', spreadsheet, bounds, month).finally(
      () => {
        if (isCurrent) setIsWarm(true);
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [bounds, month, spreadsheet]);

  const groups = (categories?.grouped ?? []).filter(
    group => !group.is_income && !group.hidden,
  );
  const numbers = useBudgetNumbers(
    activeMonth,
    groups.flatMap(group =>
      (group.categories ?? []).filter(category => !category.hidden),
    ),
  );

  // A category picked in the search is shown, also when its group is folded
  const isReady = bounds != null && categories != null && isWarm;
  const wantedId: unknown = visitState?.categoryId;
  const wantedGroup = groups.find(group =>
    group.categories?.some(category => category.id === wantedId),
  )?.id;
  useEffect(() => {
    if (!isReady || typeof wantedId !== 'string') return;
    if (wantedGroup) setGroupOpen(wantedGroup);
    // Once the row is there
    const timer = setTimeout(() =>
      document
        .querySelector(`[data-category="${CSS.escape(wantedId)}"]`)
        ?.scrollIntoView({ block: 'center' }),
    );
    return () => clearTimeout(timer);
  }, [isReady, visit, wantedId, wantedGroup]);

  if (!bounds || !categories || !isWarm) {
    return null;
  }

  const selectedCategory =
    selected.length === 1
      ? categories.list.find(category => category.id === selected[0])
      : undefined;

  const onShowActivity = (categoryId: string, activityMonth: string) => {
    void navigate('/accounts', {
      state: {
        goBack: true,
        categoryId,
        filterConditions: [
          { field: 'category', op: 'is', value: categoryId, type: 'id' },
          {
            field: 'date',
            op: 'is',
            value: activityMonth,
            options: { month: true },
            type: 'date',
          },
        ],
      },
    });
  };

  // Counted for the month the rows are filtered by. Hidden categories have
  // no row, so they don't count.
  const countOf = (wanted: PlanFilter) =>
    [...numbers.values()].filter(each =>
      matchesFilter(wanted, each.status, each.numbers),
    ).length;
  const counts = {
    overspent: countOf('overspent'),
    underfunded: countOf('underfunded'),
  };
  const filters: Array<[PlanFilter, string]> = [
    ['all', t('All')],
    ['overspent', t('Overspent')],
    ['underfunded', t('Needs money')],
    ['overfunded', t('Over target')],
    ['available', t('Has money')],
    ['snoozed', t('Paused')],
  ];

  const filterBar = (
    <FilterChips
      filters={filters}
      counts={counts}
      value={filter}
      onChange={setFilter}
    />
  );

  return (
    <SheetNameProvider name={monthUtils.sheetForMonth(month)}>
      {/* The header and filters stay put while the budget and the side pane
          each scroll on their own. */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          background: gw.page,
          color: gw.text,
          fontFamily: gw.font,
        }}
      >
        <main
          style={{
            boxSizing: 'border-box',
            flex: 1,
            minHeight: 0,
            padding: `14px ${ROOM} 0`,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            minWidth: 0,
          }}
        >
          <PlanHeader
            month={month}
            activeMonth={activeMonth}
            monthCount={monthCount}
            canGoBack={month > bounds.start}
            canGoForward={month < bounds.end}
            bounds={bounds}
            toolbar={
              <PlanToolbar
                activeMonth={activeMonth}
                isCompact={isCompact}
                onUndo={undo}
                onRedo={redo}
                onToggleCompact={() => {
                  setIsCompact(!isCompact);
                  saveCompactView(!isCompact);
                }}
              />
            }
            // Every month is already warmed up, so switching months keeps
            // the screen in place and only the numbers change.
            onChangeMonth={setStartMonthPref}
            onChangeMonthCount={count => {
              setMaxMonthsPref(count);
              // Two months need the width, so the sidebar tucks away; going
              // back to one month brings it back if it was pinned before.
              if (count > 1) {
                pinnedBeforeTwoMonths.current = floatingSidebar === false;
                setFloatingSidebar(true);
              } else if (pinnedBeforeTwoMonths.current) {
                pinnedBeforeTwoMonths.current = false;
                setFloatingSidebar(false);
              }
            }}
          />

          <div className={noticesClass}>
            <DemoCard />
            <ExchangeBanner />
            <AddressBanner />
            <BankLinkBanner />
            <ImportCheckCard />
            <CarryOverCard />
            <FirstMonthCard />
            <BackupBanner />
            <InstallBanner />
          </div>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              gap: `min(20px, ${ROOM})`,
              alignItems: 'stretch',
            }}
          >
            <PlanTable
              months={months}
              groups={groups}
              collapsed={collapsed}
              filter={filter}
              onToggleGroup={id =>
                setCollapsedPref(
                  collapsed.includes(id)
                    ? collapsed.filter(other => other !== id)
                    : [...collapsed, id],
                )
              }
              onToggleAllGroups={() =>
                setCollapsedPref(
                  groups.every(group => collapsed.includes(group.id))
                    ? []
                    : groups.map(group => group.id),
                )
              }
              onSetBudget={(budgetMonth, category, amount) => {
                // Assigning in a month makes it the one Assign works on.
                setActiveMonthChoice(budgetMonth);
                applyBudgetAction.mutate({
                  month: budgetMonth,
                  type: 'budget-amount',
                  args: { category, amount },
                });
              }}
              onShowActivity={onShowActivity}
              isCompact={isCompact}
              selected={selected}
              onSelect={(ids, isSelected) =>
                setSelected(current =>
                  isSelected
                    ? [...new Set([...current, ...ids])]
                    : current.filter(id => !ids.includes(id)),
                )
              }
              onPickCategory={(id, isAdditive) =>
                setSelected(current => {
                  if (isAdditive) {
                    return current.includes(id)
                      ? current.filter(other => other !== id)
                      : [...current, id];
                  }
                  // A second click on the only selected category clears it.
                  return current.length === 1 && current[0] === id ? [] : [id];
                })
              }
              activeMonth={activeMonth}
              activeMonths={
                isBothMonths && months.length > 1 ? months : [activeMonth]
              }
              onActivateMonth={(picked, isAdditive) => {
                // Ctrl/Shift-click adds the other month, for Quick fill.
                setIsBothMonths(isAdditive && picked !== activeMonth);
                setActiveMonthChoice(picked);
              }}
              filterBar={filterBar}
            />
            <div
              style={{
                // On smaller screens the pane gives up width before the
                // table does.
                flex: `0 1 ${SIDE_PANE_WIDTH}px`,
                width: SIDE_PANE_WIDTH,
                minWidth: 'clamp(236px, calc(100vw - 522px), 300px)',
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              {/* The pane follows the active month, in one- or two-month view. */}
              <SheetNameProvider name={monthUtils.sheetForMonth(activeMonth)}>
                <UnassignedCard
                  month={activeMonth}
                  selectedCategoryId={selectedCategory?.id}
                  hasTotals={selected.length === 0}
                />
                {selectedCategory ? (
                  <CategoryPane
                    key={selectedCategory.id}
                    category={selectedCategory}
                    onClose={() => setSelected([])}
                    month={activeMonth}
                    months={months}
                    isBothMonths={isBothMonths && months.length > 1}
                    onToggleBothMonths={() => setIsBothMonths(!isBothMonths)}
                  />
                ) : (
                  <SideCards
                    month={activeMonth}
                    selected={selected}
                    onClearSelection={() => setSelected([])}
                    months={months}
                    isBothMonths={isBothMonths && months.length > 1}
                    onToggleBothMonths={() => setIsBothMonths(!isBothMonths)}
                  />
                )}
              </SheetNameProvider>
            </div>
          </div>
        </main>
      </div>
    </SheetNameProvider>
  );
}

/**
 * The space at the page's sides. Half a laptop screen gives some of it up,
 * so every column keeps its place beside the side pane.
 */
const ROOM = 'clamp(12px, calc((100vw - 640px) / 8), 24px)';

const COMPACT_KEY = 'guapwise-compact-view';

/** Compact view is a per-device choice, so it lives in this browser only. */
function readCompactView() {
  try {
    return window.localStorage.getItem(COMPACT_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveCompactView(isCompact: boolean) {
  try {
    window.localStorage.setItem(COMPACT_KEY, String(isCompact));
  } catch {
    // Private windows can refuse storage; the choice just won't stick.
  }
}
