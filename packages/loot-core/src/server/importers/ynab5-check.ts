import { logger } from '#platform/server/log';
import { send } from '#server/main-app';
import * as monthUtils from '#shared/months';

import type { Budget } from './ynab5-types';

/**
 * GuapWise: after a YNAB import, the numbers GuapWise shows are compared
 * with the numbers YNAB itself had in the export (account balances,
 * every category's Assigned / Activity / Available in every month, and
 * Unassigned in every month). The result is kept in the synced pref
 * `guapwise-import-check` and shown once as a dismissible card on the
 * Budget screen, so the first import can be trusted at a glance.
 */

/** The card shows a handful of differing lines, never hundreds. */
const MAX_DIFFERENCES = 12;

export const IMPORT_CHECK_PREF = 'guapwise-import-check';

export type AccountDifference = {
  name: string;
  expected: number;
  /** Null when the account could not be found after the import. */
  actual: number | null;
};

export type CategoryDifference = {
  month: string;
  name: string;
  field: 'budgeted' | 'spent' | 'balance';
  expected: number;
  actual: number;
};

export type UnassignedDifference = {
  month: string;
  expected: number;
  actual: number;
};

export type ImportCheck = {
  version: 1;
  accounts: {
    total: number;
    matching: number;
    differing: AccountDifference[];
  };
  categoryMonths: {
    total: number;
    matching: number;
    differing: CategoryDifference[];
  };
  unassigned: {
    total: number;
    matching: number;
    differing: UnassignedDifference[];
    /** First month after the last difference, when later months match. */
    matchesFrom: string | null;
  };
};

/** What GuapWise holds after the import, in cents. */
export type ImportedNumbers = {
  accounts: Array<{ name: string; balance: number }>;
  months: Array<{
    month: string;
    toBudget: number;
    categories: Array<{
      name: string;
      budgeted: number;
      spent: number;
      balance: number;
    }>;
  }>;
};

const IGNORED_GROUPS = ['Internal Master Category', 'Credit Card Payments'];

function cents(milliunits: number) {
  return Math.round(milliunits / 10);
}

function lower(name: string) {
  return name.trim().toLowerCase();
}

/** Pure comparison of the export with what the import produced. */
export function compareImport(
  data: Budget,
  found: ImportedNumbers,
): ImportCheck {
  const check: ImportCheck = {
    version: 1,
    accounts: { total: 0, matching: 0, differing: [] },
    categoryMonths: { total: 0, matching: 0, differing: [] },
    unassigned: { total: 0, matching: 0, differing: [], matchesFrom: null },
  };

  for (const account of data.accounts ?? []) {
    if (account.deleted) continue;
    check.accounts.total++;
    const expected = cents(account.balance);
    const imported = found.accounts.find(
      candidate => lower(candidate.name) === lower(account.name),
    );
    if (imported && imported.balance === expected) {
      check.accounts.matching++;
    } else if (check.accounts.differing.length < MAX_DIFFERENCES) {
      check.accounts.differing.push({
        name: account.name,
        expected,
        actual: imported ? imported.balance : null,
      });
    }
  }

  const ignoredGroupIds = new Set(
    (data.category_groups ?? [])
      .filter(group => IGNORED_GROUPS.includes(group.name))
      .map(group => group.id),
  );
  // A name that two live categories share cannot be matched to one result.
  const nameCounts = new Map<string, number>();
  for (const category of data.categories ?? []) {
    if (category.deleted) continue;
    nameCounts.set(
      lower(category.name),
      (nameCounts.get(lower(category.name)) ?? 0) + 1,
    );
  }

  const foundByMonth = new Map(found.months.map(entry => [entry.month, entry]));
  let lastDifferingMonth: string | null = null;
  let lastComparedMonth: string | null = null;

  for (const ynabMonth of [...(data.months ?? [])].sort((a, b) =>
    a.month.localeCompare(b.month),
  )) {
    if (ynabMonth.deleted) continue;
    const month = monthUtils.monthFromDate(ynabMonth.month);
    const imported = foundByMonth.get(month);
    if (!imported) continue;

    lastComparedMonth = month;
    const expectedUnassigned = cents(ynabMonth.to_be_budgeted);
    check.unassigned.total++;
    if (imported.toBudget === expectedUnassigned) {
      check.unassigned.matching++;
    } else {
      lastDifferingMonth = month;
      if (check.unassigned.differing.length < MAX_DIFFERENCES) {
        check.unassigned.differing.push({
          month,
          expected: expectedUnassigned,
          actual: imported.toBudget,
        });
      }
    }

    const importedByName = new Map(
      imported.categories.map(category => [lower(category.name), category]),
    );
    for (const category of ynabMonth.categories ?? []) {
      if (category.deleted || ignoredGroupIds.has(category.category_group_id)) {
        continue;
      }
      if ((nameCounts.get(lower(category.name)) ?? 0) !== 1) continue;
      const result = importedByName.get(lower(category.name));
      if (!result) continue;

      check.categoryMonths.total++;
      const fields = [
        ['budgeted', cents(category.budgeted), result.budgeted],
        ['spent', cents(category.activity), result.spent],
        ['balance', cents(category.balance), result.balance],
      ] as const;
      const differing = fields.find(
        ([, expected, actual]) => expected !== actual,
      );
      if (!differing) {
        check.categoryMonths.matching++;
      } else if (check.categoryMonths.differing.length < MAX_DIFFERENCES) {
        check.categoryMonths.differing.push({
          month,
          name: category.name,
          field: differing[0],
          expected: differing[1],
          actual: differing[2],
        });
      }
    }
  }

  if (
    lastDifferingMonth &&
    lastComparedMonth &&
    lastDifferingMonth < lastComparedMonth
  ) {
    check.unassigned.matchesFrom = monthUtils.addMonths(lastDifferingMonth, 1);
  }

  return check;
}

async function readImportedNumbers(): Promise<ImportedNumbers> {
  const accounts = await send('api/accounts-get');
  const found: ImportedNumbers = { accounts: [], months: [] };

  for (const account of accounts) {
    found.accounts.push({
      name: account.name,
      // Far-future cutoff: the export's balance counts every transaction.
      balance: await send('account-balance', {
        id: account.id,
        cutoff: '2999-12-31',
      }),
    });
  }

  for (const month of await send('api/budget-months')) {
    const detail = await send('api/budget-month', { month });
    found.months.push({
      month,
      toBudget: detail.toBudget,
      categories: detail.categoryGroups.flatMap(group =>
        (group.categories ?? []).map(category => ({
          name: String(category.name),
          budgeted: Number(category.budgeted ?? 0),
          spent: Number(category.spent ?? category.received ?? 0),
          balance: Number(category.balance ?? 0),
        })),
      ),
    });
  }

  return found;
}

/**
 * Runs after the import has finished and the budget is loaded. A problem
 * here must never fail the import itself: the card is a bonus.
 */
export async function saveImportCheck(data: Budget) {
  try {
    const check = compareImport(data, await readImportedNumbers());
    await send('preferences/save', {
      id: IMPORT_CHECK_PREF,
      value: JSON.stringify(check),
    });
  } catch (error) {
    logger.warn('Could not check the import against the export', error);
  }
}
