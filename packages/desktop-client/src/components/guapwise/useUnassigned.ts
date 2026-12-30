import { useEffect, useState } from 'react';

import * as monthUtils from '@actual-app/core/shared/months';
import { useQuery } from '@tanstack/react-query';

import { budgetBoundsQueries } from '#budget';
import { useSpreadsheet } from '#hooks/useSpreadsheet';
import { envelopeBudget } from '#spreadsheet/bindings';

/**
 * Unassigned is one number for the whole budget: what is left after every
 * month's assignments, past and future. That is the leftover of the budget's
 * last month, without the overspending from this month on, which only comes
 * out of Unassigned once its month is over (or when covered by hand).
 *
 * Every screen reads it here, so the header, the pop-ups and the phone always
 * say the same. Null while it loads. The AI connection has the same rule in
 * `unassignedNow` (loot-core server/ai).
 */
export function useUnassigned(): number | null {
  const spreadsheet = useSpreadsheet();
  const { data: bounds } = useQuery(budgetBoundsQueries.bounds());
  const end = bounds?.end;
  const [values, setValues] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!end) return;
    const unbinds = cellsBehindUnassigned(end).map(({ sheet, cell }) =>
      spreadsheet.bind(sheet, cell, ({ value }) => {
        const amount = Number(value ?? 0);
        const key = `${sheet}!${cell}`;
        setValues(current =>
          current[key] === amount ? current : { ...current, [key]: amount },
        );
      }),
    );
    return () => unbinds.forEach(unbind => unbind());
  }, [spreadsheet, end]);

  return end ? addUpUnassigned(end, values) : null;
}

/** The last month's leftover first, then the overspending to add back. */
function cellsBehindUnassigned(end: string) {
  const next = monthUtils.addMonths(monthUtils.currentMonth(), 1);
  const later = next <= end ? monthUtils.rangeInclusive(next, end) : [];
  return [
    { sheet: monthUtils.sheetForMonth(end), cell: envelopeBudget.toBudget },
    ...later.map(month => ({
      sheet: monthUtils.sheetForMonth(month),
      cell: envelopeBudget.lastMonthOverspent,
    })),
  ];
}

/** Exported for its test. Null until every month has reported. */
export function addUpUnassigned(
  end: string,
  values: Record<string, number>,
): number | null {
  let total = 0;
  for (const [index, { sheet, cell }] of cellsBehindUnassigned(end).entries()) {
    const value = values[`${sheet}!${cell}`];
    if (value === undefined) return null;
    // "Overspent last month" is zero or less
    total += index === 0 ? value : -value;
  }
  return total;
}
