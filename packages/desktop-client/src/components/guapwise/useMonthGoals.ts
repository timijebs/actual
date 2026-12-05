import { useEffect, useState } from 'react';

import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import type { Template } from '@actual-app/core/types/models/templates';

import { useCategories } from '#hooks/useCategories';
import { useSpreadsheet } from '#hooks/useSpreadsheet';

/** What a category's target asks for in one month. */
export type MonthGoal = {
  goal: number | null;
  /** A balance to reach (YNAB's "have a balance of"), not a monthly amount. */
  isLongGoal: boolean;
};

export function parseTemplates(goalDef: string | null | undefined) {
  if (!goalDef) return [];
  try {
    const parsed: unknown = JSON.parse(goalDef);
    return Array.isArray(parsed)
      ? (parsed as Template[]).filter(template => template.type !== 'error')
      : [];
  } catch {
    return [];
  }
}

/**
 * Like YNAB, every month shows what its targets need, including months the
 * targets were never run in. Actual only stores a target's amount for a
 * month once its templates run, so ask the target engine for each one.
 */
export function useMonthGoals(month: string) {
  const { data: categories } = useCategories();
  const [goals, setGoals] = useState<Map<string, MonthGoal>>(() => new Map());
  // A target like "reach €3,500 by January" depends on what was left at the
  // end of last month, so work it out again when that changes.
  const spreadsheet = useSpreadsheet();
  const [lastMonthVersion, setLastMonthVersion] = useState('');
  useEffect(() => {
    const previous = monthUtils.sheetForMonth(monthUtils.subMonths(month, 1));
    const values: Record<string, unknown> = {};
    const update = (field: string) => (result: { value: unknown }) => {
      values[field] = result.value;
      setLastMonthVersion(JSON.stringify(values));
    };
    const unbindAssigned = spreadsheet.bind(
      previous,
      'total-budgeted',
      update('assigned'),
    );
    const unbindSpent = spreadsheet.bind(
      previous,
      'total-spent',
      update('spent'),
    );
    return () => {
      unbindAssigned();
      unbindSpent();
    };
  }, [spreadsheet, month]);

  const key = JSON.stringify(
    (categories?.list ?? [])
      .filter(category => category.goal_def)
      .map(category => [category.id, category.goal_def]),
  );

  useEffect(() => {
    let isCurrent = true;
    const entries: Array<[string, string]> = JSON.parse(key);
    void Promise.all(
      entries.map(async ([categoryId, goalDef]) => {
        const templates = parseTemplates(goalDef);
        if (templates.length === 0) return null;
        try {
          const result = await send('budget/dry-run-category-template', {
            month,
            categoryId,
            templates,
          });
          return [
            categoryId,
            { goal: result.goal, isLongGoal: result.longGoal },
          ] as const;
        } catch {
          return null;
        }
      }),
    ).then(results => {
      if (!isCurrent) return;
      const next = new Map<string, MonthGoal>();
      for (const result of results) {
        if (result) next.set(result[0], result[1]);
      }
      setGoals(next);
    });
    return () => {
      isCurrent = false;
    };
  }, [key, month, lastMonthVersion]);

  return goals;
}
