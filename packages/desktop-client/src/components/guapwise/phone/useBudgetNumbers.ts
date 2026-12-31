import { useEffect, useState } from 'react';

import { targetForMonth } from '@actual-app/core/shared/guapwise-targets';
import * as monthUtils from '@actual-app/core/shared/months';
import type { CategoryEntity } from '@actual-app/core/types/models';

import { sumAmounts } from '#components/guapwise/PlanTable';
import { describeCategory } from '#components/guapwise/planUtils';
import type {
  CategoryNumbers,
  CategoryStatus,
} from '#components/guapwise/planUtils';
import { usePayInNMonth } from '#components/guapwise/usePayInNMonth';
import { useSnoozed } from '#components/guapwise/useSnoozed';
import { evaluateFor, targetsFrom } from '#components/guapwise/useTarget';
import { useUpcoming } from '#components/guapwise/useUpcoming';
import type { Upcoming } from '#components/guapwise/useUpcoming';
import { useSpreadsheet } from '#hooks/useSpreadsheet';
import { useSelector } from '#redux';
import { envelopeBudget } from '#spreadsheet/bindings';

export type CategoryMonth = {
  numbers: CategoryNumbers;
  status: CategoryStatus;
  /** 0 to 100, how full its ring is. */
  progress: number;
  /** What it still asks for this month. */
  need: number;
  upcoming: Upcoming[];
};

/**
 * Every category's month in one place, so the phone's Budget can count its
 * filters and add up its groups. The same rules as the laptop's rows.
 */
export function useBudgetNumbers(
  month: string,
  categories: CategoryEntity[],
): Map<string, CategoryMonth> {
  const values = useSheetValues(
    monthUtils.sheetForMonth(month),
    categories.flatMap(({ id }) => [
      envelopeBudget.catBudgeted(id),
      envelopeBudget.catSumAmount(id),
      envelopeBudget.catBalance(id),
    ]),
  );
  const prefs = useSelector(state => state.prefs.synced);
  const { ids: snoozedIds } = useSnoozed(month);
  const payInN = usePayInNMonth(month).byCategory;
  const upcomingByCategory = useUpcoming(month);

  // Without its numbers yet, a category is left out rather than shown at zero
  const loaded = categories.filter(
    ({ id }) => values[envelopeBudget.catBalance(id)] != null,
  );
  return new Map(
    loaded.map(({ id, goal_def }) => {
      const cells = {
        budgeted: values[envelopeBudget.catBudgeted(id)] ?? 0,
        spent: values[envelopeBudget.catSumAmount(id)] ?? 0,
        balance: values[envelopeBudget.catBalance(id)] ?? 0,
        isSnoozed: snoozedIds.includes(id),
      };
      const upcoming = upcomingByCategory.get(id) ?? [];
      const target = targetForMonth(
        targetsFrom(prefs[`guapwise-target-${id}`], goal_def),
        month,
      );
      const numbers: CategoryNumbers = {
        ...cells,
        target: evaluateFor(target, month, {
          ...cells,
          payInN: payInN.get(id)?.month ?? 0,
        }),
        bills: sumAmounts(upcoming),
      };
      const { status, progress, need } = describeCategory(numbers);
      return [id, { numbers, status, progress, need, upcoming }];
    }),
  );
}

/**
 * Many cells of one sheet, kept up to date together. Another month's values
 * stay on the screen until the new ones arrive, so amounts never flash zero.
 */
function useSheetValues(sheet: string, cells: string[]) {
  const spreadsheet = useSpreadsheet();
  const [values, setValues] = useState<Record<string, number>>({});
  const cellsKey = cells.join('|');

  useEffect(() => {
    let changes: Record<string, number> = {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unbinds = (cellsKey === '' ? [] : cellsKey.split('|')).map(cell =>
      spreadsheet.bind(sheet, cell, ({ value }) => {
        changes[cell] = Number(value ?? 0);
        timer ??= setTimeout(() => {
          const next = changes;
          changes = {};
          timer = undefined;
          setValues(current => ({ ...current, ...next }));
        });
      }),
    );
    return () => {
      clearTimeout(timer);
      unbinds.forEach(unbind => unbind());
    };
  }, [spreadsheet, sheet, cellsKey]);

  return values;
}
