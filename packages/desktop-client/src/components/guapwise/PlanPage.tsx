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

import { PlanHeader } from './PlanHeader';
import { PlanTable } from './PlanTable';
import type { PlanFilter } from './planUtils';
import { SideCards } from './SideCards';
import { gw } from './tokens';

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
  const [collapsedPref, setCollapsedPref] = useLocalPref('budget.collapsed');
  const [filter, setFilter] = useState<PlanFilter>('all');
  const [selected, setSelected] = useState<string[]>([]);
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
    ['underfunded', t('Underfunded')],
    ['overfunded', t('Overfunded')],
    ['available', t('Money available')],
  ];

  return (
    <SheetNameProvider name={monthUtils.sheetForMonth(month)}>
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
            padding: '48px 28px 40px',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            minWidth: 0,
          }}
        >
          <PlanHeader
            month={month}
            monthCount={monthCount}
            canGoBack={month > bounds.start}
            canGoForward={month < bounds.end}
            onChangeMonth={next => {
              setIsWarm(false);
              setStartMonthPref(next);
            }}
            onChangeMonthCount={setMaxMonthsPref}
          />

          <div
            role="group"
            aria-label={t('Filter categories')}
            style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
          >
            {filters.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={css({
                  minHeight: 36,
                  padding: '6px 14px',
                  borderRadius: 999,
                  border: `1px solid ${filter === value ? gw.gold : gw.line}`,
                  background: filter === value ? gw.gold : gw.surfaceRaised,
                  color: filter === value ? gw.onGold : gw.text,
                  font: 'inherit',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                })}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            style={{
              display: 'flex',
              gap: 24,
              alignItems: 'flex-start',
              flexWrap: 'wrap',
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
              onSetBudget={(budgetMonth, category, amount) =>
                applyBudgetAction.mutate({
                  month: budgetMonth,
                  type: 'budget-amount',
                  args: { category, amount },
                })
              }
              onShowActivity={onShowActivity}
              onAddGroup={onAddGroup}
              onUndo={undo}
              onRedo={redo}
              selected={selected}
              onSelect={(ids, isSelected) =>
                setSelected(current =>
                  isSelected
                    ? [...new Set([...current, ...ids])]
                    : current.filter(id => !ids.includes(id)),
                )
              }
            />
            {monthCount === 1 && (
              <SideCards
                month={month}
                selected={selected}
                onClearSelection={() => setSelected([])}
              />
            )}
          </div>
        </main>
      </div>
    </SheetNameProvider>
  );
}
