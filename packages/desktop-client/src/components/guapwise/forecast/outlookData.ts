import type {
  Outlook,
  OutlookAccount,
} from '@actual-app/core/server/forecast/guapwise-outlook';

/** The account that holds expected money inside a forecast. */
export const EXPECTED_MONEY_NAME = 'Expected money';

export function isExpectedAccount(account: Pick<OutlookAccount, 'name'>) {
  return account.name === EXPECTED_MONEY_NAME;
}

/** Days since 1970, for a numeric chart axis. */
export function dayNumber(date: string) {
  return Math.round(Date.parse(date + 'T00:00:00Z') / 86_400_000);
}

export type OutlookSummary =
  | { kind: 'none' }
  | {
      kind: 'summary';
      /** The money of all the accounts together, expected pay included. */
      together: {
        /** The first day it is below zero, if it ever is. */
        belowOn: string | null;
        /** It already is, today. */
        isNow: boolean;
        lowest: { balance: number; date: string };
      };
      /**
       * The first real account that goes below zero on its own, whatever the
       * others hold. Expected money is not an account the person pays from.
       */
      dip: { account: OutlookAccount; date: string; isNow: boolean } | null;
    };

/**
 * What to tell the person: whether their money together goes below zero
 * (expected pay counts, so nobody has to pick an account for it), and which
 * account dips on its own.
 */
export function summarizeOutlook(
  outlook: Outlook,
  accountIds?: string[] | null,
): OutlookSummary {
  const inScope = outlook.accounts.filter(
    account => !accountIds || accountIds.includes(account.id),
  );
  if (inScope.length === 0 || outlook.rows.length === 0) {
    return { kind: 'none' };
  }

  let lowest = { balance: Infinity, date: outlook.startDate };
  let belowOn: string | null = null;
  for (const row of outlook.rows) {
    const total = inScope.reduce(
      (sum, account) => sum + (row.balances[account.id] ?? 0),
      0,
    );
    if (total < lowest.balance) {
      lowest = { balance: total, date: row.date };
    }
    if (belowOn === null && total < 0) {
      belowOn = row.date;
    }
  }

  const dipping = inScope
    .filter(account => !isExpectedAccount(account))
    .filter(account => account.firstBelowZero != null)
    .sort((a, b) => a.firstBelowZero!.localeCompare(b.firstBelowZero!));

  return {
    kind: 'summary',
    together: {
      belowOn,
      isNow: belowOn === outlook.startDate,
      lowest,
    },
    dip:
      dipping.length > 0
        ? {
            account: dipping[0],
            date: dipping[0].firstBelowZero!,
            isNow: dipping[0].firstBelowZero === outlook.startDate,
          }
        : null,
  };
}

export type OutlookChartRow = {
  x: number;
  date: string;
  total: number;
  moves: Outlook['rows'][number]['moves'];
  [accountId: string]: unknown;
};

/** Chart rows: each day something changes, plus the together total. */
export function chartRows(
  outlook: Outlook,
  accountIds?: string[] | null,
): OutlookChartRow[] {
  const ids = outlook.accounts
    .filter(account => !accountIds || accountIds.includes(account.id))
    .map(account => account.id);
  return outlook.rows.map(row => {
    let total = 0;
    const balances: Record<string, number> = {};
    for (const id of ids) {
      const balance = row.balances[id] ?? 0;
      balances[id] = balance;
      total += balance;
    }
    return {
      ...balances,
      x: dayNumber(row.date),
      date: row.date,
      total,
      moves: row.moves,
    };
  });
}
