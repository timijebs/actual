import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';
import { useQuery } from '@tanstack/react-query';

import {
  budgetBoundsQueries,
  useBudgetActions,
  useCreateCategoryGroupMutation,
} from '#budget';
import { Budget } from '#components/budget';
import { prewarmAllMonths } from '#components/budget/util';
import { useCategories } from '#hooks/useCategories';
import { useGlobalPref } from '#hooks/useGlobalPref';
import { useLocalPref } from '#hooks/useLocalPref';
import { useNavigate } from '#hooks/useNavigate';
import { SheetNameProvider } from '#hooks/useSheetName';
import { useSpreadsheet } from '#hooks/useSpreadsheet';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import { redo, undo } from '#undo';

import { CategoryPane } from './CategoryPane';
import { PlanHeader } from './PlanHeader';
import { PlanTable, PlanToolbar } from './PlanTable';
import type { PlanFilter } from './planUtils';
import { SideCards } from './SideCards';
import { gw, PLAN_TAB_ROW_HEIGHT, SIDE_PANE_WIDTH } from './tokens';

/**
 * GuapWise Plan screen: a YNAB-style layout over Actual's envelope budget.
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
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const spreadsheet = useSpreadsheet();
  const currentMonth = monthUtils.currentMonth();
  const [startMonthPref, setStartMonthPref] = useLocalPref('budget.startMonth');
  const [maxMonthsPref, setMaxMonthsPref] = useGlobalPref('maxMonths');
  const [, setFloatingSidebar] = useGlobalPref('floatingSidebar');
  const [collapsedPref, setCollapsedPref] = useLocalPref('budget.collapsed');
  const [filter, setFilter] = useState<PlanFilter>('all');
  const [isCompact, setIsCompact] = useState(readCompactView);
  const [selected, setSelected] = useState<string[]>([]);
  const [activeMonthChoice, setActiveMonthChoice] = useState<string | null>(
    null,
  );
  const [isWarm, setIsWarm] = useState(false);
  const { data: bounds } = useQuery(budgetBoundsQueries.bounds());
  const { data: categories } = useCategories();
  const applyBudgetAction = useBudgetActions();
  const createCategoryGroup = useCreateCategoryGroupMutation();

  const monthCount = Math.min(2, Math.max(1, maxMonthsPref || 1));
  const collapsed = collapsedPref ?? [];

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

  if (!bounds || !categories || !isWarm) {
    return null;
  }

  const groups = categories.grouped.filter(
    group => !group.is_income && !group.hidden,
  );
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

  const onAddGroup = () => {
    dispatch(
      pushModal({
        modal: {
          name: 'new-category-group',
          options: {
            onValidate: name => (!name ? t('Name is required.') : null),
            onSubmit: async name => {
              createCategoryGroup.mutate({ name });
            },
          },
        },
      }),
    );
  };

  const filters: Array<[PlanFilter, string]> = [
    ['all', t('All')],
    ['overspent', t('Overspent')],
    ['underfunded', t('Needs money')],
    ['overfunded', t('Over target')],
    ['available', t('Has money')],
    ['snoozed', t('Paused')],
  ];

  const isTight = monthCount > 1;
  const filterBar = (
    <div
      role="group"
      aria-label={t('Filter categories')}
      style={{
        display: 'flex',
        gap: isTight ? 4 : 8,
        // One line always, so the month tabs keep their height; with two
        // months the chips shrink, and any that don't fit scroll sideways.
        flexWrap: 'nowrap',
        overflowX: 'auto',
        minWidth: 0,
      }}
    >
      {filters.map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={filter === value}
          onClick={() => setFilter(value)}
          className={css({
            minHeight: 28,
            padding: isTight ? '2px 8px' : '3px 12px',
            flexShrink: 0,
            borderRadius: 999,
            border: `1px solid ${filter === value ? gw.gold : gw.line}`,
            background: filter === value ? gw.gold : gw.surfaceRaised,
            color: filter === value ? gw.onGold : gw.text,
            font: 'inherit',
            fontSize: isTight ? 12 : 13,
            fontWeight: 500,
            whiteSpace: 'nowrap',
            cursor: 'pointer',
          })}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <SheetNameProvider name={monthUtils.sheetForMonth(month)}>
      {/* Like YNAB, the header and filters stay put while the budget and
          the side pane each scroll on their own. */}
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
            // One top row holds the menu, months, Unassigned and the app buttons.
            padding: '12px 24px 0',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            minWidth: 0,
          }}
        >
          <PlanHeader
            month={month}
            activeMonth={activeMonth}
            monthCount={monthCount}
            selectedCategoryId={selectedCategory?.id}
            canGoBack={month > bounds.start}
            canGoForward={month < bounds.end}
            bounds={bounds}
            // Every month is already warmed up, so switching months keeps
            // the screen in place and only the numbers change.
            onChangeMonth={setStartMonthPref}
            onChangeMonthCount={count => {
              setMaxMonthsPref(count);
              // Two months need the width, so the sidebar tucks away.
              if (count > 1) setFloatingSidebar(true);
            }}
          />

          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              gap: 16,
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
              onActivateMonth={setActiveMonthChoice}
              filterBar={filterBar}
              onAddGroup={onAddGroup}
            />
            {/* The side pane, with the Budget's actions in the strip above
                it, level with the filters. */}
            <div
              style={{
                // On smaller screens the pane gives up width before the
                // table does.
                flex: `0 1 ${SIDE_PANE_WIDTH}px`,
                width: SIDE_PANE_WIDTH,
                minWidth: 300,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div
                style={{
                  height: PLAN_TAB_ROW_HEIGHT,
                  flexShrink: 0,
                  display: 'flex',
                  // Level with the filter chips beside it.
                  alignItems: 'center',
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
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
                </div>
              </div>
              {/* The pane follows the active month, in one- or two-month view. */}
              <SheetNameProvider name={monthUtils.sheetForMonth(activeMonth)}>
                {selectedCategory ? (
                  <CategoryPane
                    key={selectedCategory.id}
                    category={selectedCategory}
                    month={activeMonth}
                  />
                ) : (
                  <SideCards
                    month={activeMonth}
                    selected={selected}
                    onClearSelection={() => setSelected([])}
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
