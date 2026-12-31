import { send } from '@actual-app/core/platform/client/connection';
import {
  evaluateTarget,
  isTargetActive,
  readTargets,
  replaceTarget,
  serializeTargets,
  targetForMonth,
  targetFromTemplates,
} from '@actual-app/core/shared/guapwise-targets';
import type {
  GwTarget,
  TargetResult,
} from '@actual-app/core/shared/guapwise-targets';
import * as monthUtils from '@actual-app/core/shared/months';
import type { Template } from '@actual-app/core/types/models/templates';

import { useCategories } from '#hooks/useCategories';
import { mergeSyncedPrefs } from '#prefs/prefsSlice';
import { useDispatch, useSelector } from '#redux';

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
 * A category's targets over time: the ones GuapWise saved, or one read from
 * Actual's templates for budgets set up before GuapWise kept its own. A
 * saved empty value means the target was deleted.
 */
export function useTargets(categoryId: string): GwTarget[] {
  const saved = useSelector(
    state => state.prefs.synced[`guapwise-target-${categoryId}`],
  );
  const { data: categories } = useCategories();
  const category = categories?.list.find(each => each.id === categoryId);
  return targetsFrom(saved, category?.goal_def);
}

/** The same, from the saved preference and the category's old templates. */
export function targetsFrom(
  saved: string | undefined,
  goalDef: string | null | undefined,
): GwTarget[] {
  if (saved !== undefined) return readTargets(saved);
  const old = targetFromTemplates(parseTemplates(goalDef));
  return old ? [old] : [];
}

/** The category's target in `month`: the one that applies then, if any. */
export function useTarget(categoryId: string, month: string): GwTarget | null {
  return targetForMonth(useTargets(categoryId), month);
}

/** Changes whenever any target is saved, for numbers that add them up. */
export function useTargetsVersion() {
  return useSelector(state =>
    Object.entries(state.prefs.synced)
      .filter(([key]) => key.startsWith('guapwise-target-'))
      .map(([key, value]) => `${key}=${value}`)
      .join('|'),
  );
}

/**
 * Saves one of a category's targets: `next` replaces `replacing` (a new one
 * when that is null; null `next` deletes it), and the others stay. Clears
 * any old Actual templates so only one definition is left.
 */
export function useSaveTarget() {
  const dispatch = useDispatch();
  return async (
    categoryId: string,
    targets: GwTarget[],
    replacing: GwTarget | null,
    next: GwTarget | null,
  ) => {
    const value = serializeTargets(replaceTarget(targets, replacing, next));
    // One server step, so the change is a single Undo.
    await send('guapwise/target-save', {
      categoryId,
      value,
      month: monthUtils.currentMonth(),
    });
    dispatch(mergeSyncedPrefs({ [`guapwise-target-${categoryId}`]: value }));
  };
}

/** What a category's target asks for in one month, from its sheet values. */
export function evaluateFor(
  target: GwTarget | null,
  month: string,
  numbers: {
    budgeted: number;
    spent: number;
    balance: number;
    isSnoozed?: boolean;
    /** The month's Pay in N instalments, positive cents. */
    payInN?: number;
  },
): TargetResult | null {
  // Before its first month a target asks for nothing, like having none.
  if (!target || !isTargetActive(target, month)) return null;
  return evaluateTarget(target, {
    month,
    currentMonth: monthUtils.currentMonth(),
    budgeted: numbers.budgeted,
    carried: numbers.balance - numbers.budgeted - numbers.spent,
    balance: numbers.balance,
    isSnoozed: numbers.isSnoozed,
    extra: numbers.payInN,
  });
}
