// GuapWise: YNAB-style Auto-Assign for envelope budgets.
//
// Each option sets every visible expense category's assigned amount for a
// month in one undoable step. The preview reports the euro total behind each
// option so the Plan screen can show it next to the button.
import * as db from '#server/db';
import * as sheet from '#server/sheet';
import { batchMessages } from '#server/sync';
import {
  evaluateTarget,
  readTargets,
  targetForMonth,
  targetFromTemplates,
} from '#shared/guapwise-targets';
import type { GwTarget } from '#shared/guapwise-targets';
import * as monthUtils from '#shared/months';

import { setBudget } from './actions';
import { cachedForPlan } from './guapwise-plan-cache';
import {
  billsCost,
  billsNeed,
  getBillsAndPayInN,
} from './guapwise-scheduled-bills';
import type { ScheduledBills } from './guapwise-scheduled-bills';

export const AUTO_ASSIGN_OPTIONS = [
  'underfunded',
  'assigned-last-month',
  'spent-last-month',
  'average-assigned',
  'average-spent',
  'reset-available',
  'reset-assigned',
] as const;

export type AutoAssignOption = (typeof AUTO_ASSIGN_OPTIONS)[number];

export type AutoAssignPreview = Record<AutoAssignOption, number> & {
  /** Sum of every category's target for the month ("Cost to be me"). */
  targets: number;
  /** Scheduled bills in the month, in categories with no target. */
  bills: number;
  /** Month totals for the same categories, for the selection summary. */
  assigned: number;
  activity: number;
  available: number;
  leftover: number;
};

const AVERAGE_MONTHS = 3;

function cellNumber(sheetName: string, cell: string): number | null {
  try {
    const value = sheet.getCell(sheetName, cell).value;
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function num(sheetName: string, cell: string): number {
  return cellNumber(sheetName, cell) ?? 0;
}

/**
 * Visible expense categories, narrowed to `onlyIds` when a selection is given.
 */
async function getExpenseCategoryIds(onlyIds?: string[]): Promise<string[]> {
  const rows = await cachedForPlan('expense-categories', () =>
    db.all<{ id: string }>(
      `
    SELECT c.id
    FROM categories c
    LEFT JOIN category_groups g ON c.cat_group = g.id
    WHERE c.tombstone = 0 AND c.hidden = 0 AND c.is_income = 0
      AND (g.hidden IS NULL OR g.hidden = 0)
    `,
    ),
  );
  const ids = rows.map(row => row.id);
  if (onlyIds && onlyIds.length > 0) {
    const wanted = new Set(onlyIds);
    return ids.filter(id => wanted.has(id));
  }
  return ids;
}

/** Categories whose target is snoozed for the month (synced preference). */
async function getSnoozedIds(month: string): Promise<Set<string>> {
  const id = `guapwise-snoozed-${month}`;
  const row = await cachedForPlan(id, () =>
    db.first<Pick<db.DbPreference, 'value'>>(
      `SELECT value FROM preferences WHERE id = ?`,
      [id],
    ),
  );
  return new Set((row?.value ?? '').split(',').filter(Boolean));
}

/**
 * Every category's GuapWise target: the saved one, or one read from the
 * Actual templates of budgets set up before GuapWise kept its own.
 */
function getTargets(): Promise<ReadonlyMap<string, GwTarget[]>> {
  return cachedForPlan('targets', loadTargets);
}

async function loadTargets(): Promise<Map<string, GwTarget[]>> {
  const targets = new Map<string, GwTarget[]>();
  const categories = await db.all<{ id: string; goal_def: string | null }>(
    `SELECT id, goal_def FROM categories WHERE tombstone = 0 AND goal_def IS NOT NULL`,
  );
  for (const { id, goal_def } of categories) {
    try {
      const parsed: unknown = JSON.parse(goal_def ?? '');
      const target = Array.isArray(parsed) ? targetFromTemplates(parsed) : null;
      if (target) targets.set(id, [target]);
    } catch {
      // Not readable: no target.
    }
  }
  const saved = await db.all<Pick<db.DbPreference, 'id' | 'value'>>(
    `SELECT id, value FROM preferences WHERE id LIKE 'guapwise-target-%'`,
  );
  for (const { id, value } of saved) {
    const categoryId = id.slice('guapwise-target-'.length);
    const list = readTargets(value);
    if (list.length > 0) targets.set(categoryId, list);
    else targets.delete(categoryId);
  }
  return targets;
}

/** What each option would assign to one category, in integer cents. */
function targetsForCategory(
  month: string,
  id: string,
  isSnoozed: boolean,
  targets: GwTarget[] | undefined,
  bills: ScheduledBills | undefined,
  /** The month's Pay in N instalments, positive cents. */
  payInN = 0,
) {
  const target = targetForMonth(targets ?? [], month);
  const sheetName = monthUtils.sheetForMonth(month);
  const budgeted = num(sheetName, `budget-${id}`);
  const leftover = num(sheetName, `leftover-${id}`);
  const spent = num(sheetName, `sum-amount-${id}`);
  // A target that starts in a later month asks for nothing yet, and leaves
  // the category to its scheduled bills like one without a target.
  const evaluated = target
    ? evaluateTarget(target, {
        month,
        currentMonth: monthUtils.currentMonth(),
        budgeted,
        carried: leftover - budgeted - spent,
        balance: leftover,
        isSnoozed,
        extra: payInN,
      })
    : null;

  const prevMonths = Array.from({ length: AVERAGE_MONTHS }, (_, i) =>
    monthUtils.sheetForMonth(monthUtils.subMonths(month, i + 1)),
  );
  const prev = prevMonths[0];
  const assignedHistory = prevMonths.map(name => num(name, `budget-${id}`));
  const spentHistory = prevMonths.map(name =>
    Math.max(0, -num(name, `sum-amount-${id}`)),
  );
  const average = (values: number[]) =>
    Math.round(values.reduce((a, b) => a + b, 0) / values.length);

  // A snoozed target asks for nothing this month, as in YNAB. With no
  // target, the bills still to come that the balance won't cover.
  const need = evaluated
    ? evaluated.need
    : isSnoozed
      ? 0
      : billsNeed(bills, leftover);

  return {
    budgeted,
    spent,
    balance: leftover,
    // What rolled in from last month: available = carried + assigned + spent.
    carried: leftover - budgeted - spent,
    goal: evaluated?.cost ?? 0,
    bills: evaluated ? 0 : billsCost(bills),
    values: {
      underfunded: budgeted + need,
      'assigned-last-month': num(prev, `budget-${id}`),
      'spent-last-month': Math.max(0, -num(prev, `sum-amount-${id}`)),
      'average-assigned': average(assignedHistory),
      'average-spent': average(spentHistory),
      'reset-available': leftover > 0 ? budgeted - leftover : budgeted,
      'reset-assigned': 0,
    } satisfies Record<AutoAssignOption, number>,
  };
}

export async function previewAutoAssign({
  month,
  categoryIds,
}: {
  month: string;
  categoryIds?: string[];
}): Promise<AutoAssignPreview> {
  const ids = await getExpenseCategoryIds(categoryIds);
  const snoozed = await getSnoozedIds(month);
  const targets = await getTargets();
  const { bills, payInN } = await getBillsAndPayInN(month);
  const totals: AutoAssignPreview = {
    underfunded: 0,
    'assigned-last-month': 0,
    'spent-last-month': 0,
    'average-assigned': 0,
    'average-spent': 0,
    'reset-available': 0,
    'reset-assigned': 0,
    targets: 0,
    bills: 0,
    assigned: 0,
    activity: 0,
    available: 0,
    leftover: 0,
  };
  for (const id of ids) {
    const {
      budgeted,
      spent,
      balance,
      carried,
      goal,
      bills: billTotal,
      values,
    } = targetsForCategory(
      month,
      id,
      snoozed.has(id),
      targets.get(id),
      bills.get(id),
      payInN.get(id)?.month,
    );
    totals.targets += goal;
    totals.bills += billTotal;
    totals.assigned += budgeted;
    totals.activity += spent;
    totals.available += balance;
    totals.leftover += carried;
    // Underfunded and the resets show how much money moves; the others show
    // the total they would assign, as YNAB does.
    totals.underfunded += values.underfunded - budgeted;
    totals['assigned-last-month'] += values['assigned-last-month'];
    totals['spent-last-month'] += values['spent-last-month'];
    totals['average-assigned'] += values['average-assigned'];
    totals['average-spent'] += values['average-spent'];
    totals['reset-available'] += budgeted - values['reset-available'];
    totals['reset-assigned'] += budgeted;
  }
  return totals;
}

/**
 * What each visible category still asks for in a month, with the target that
 * applies and the scheduled bills still to come (positive cents).
 */
export async function getCategoryNeeds(month: string) {
  const ids = await getExpenseCategoryIds();
  const snoozed = await getSnoozedIds(month);
  const targets = await getTargets();
  const { bills, payInN } = await getBillsAndPayInN(month);
  return new Map(
    ids.map(id => {
      const { budgeted, values } = targetsForCategory(
        month,
        id,
        snoozed.has(id),
        targets.get(id),
        bills.get(id),
        payInN.get(id)?.month,
      );
      return [
        id,
        {
          target: targetForMonth(targets.get(id) ?? [], month),
          isPaused: snoozed.has(id),
          need: values.underfunded - budgeted,
          upcoming: Math.max(0, -(bills.get(id)?.upcoming ?? 0)),
        },
      ];
    }),
  );
}

/** A category's saved targets, as `getCategoryNeeds` reads them. */
export async function getCategoryTargets(id: string): Promise<GwTarget[]> {
  return (await getTargets()).get(id) ?? [];
}

export async function applyAutoAssign({
  month,
  option,
  categoryIds,
}: {
  month: string;
  option: AutoAssignOption;
  categoryIds?: string[];
}): Promise<void> {
  if (!AUTO_ASSIGN_OPTIONS.includes(option)) {
    throw new Error(`Unknown auto-assign option: ${option}`);
  }
  const ids = await getExpenseCategoryIds(categoryIds);
  const snoozed = await getSnoozedIds(month);
  const targets = await getTargets();
  const { bills, payInN } =
    option === 'underfunded'
      ? await getBillsAndPayInN(month)
      : {
          bills: new Map<string, ScheduledBills>(),
          payInN: new Map<string, { month: number }>(),
        };
  await batchMessages(async () => {
    for (const id of ids) {
      const { budgeted, values } = targetsForCategory(
        month,
        id,
        snoozed.has(id),
        targets.get(id),
        bills.get(id),
        payInN.get(id)?.month,
      );
      const amount = values[option];
      if (amount !== budgeted) {
        void setBudget({ category: id, month, amount });
      }
    }
  });
}
