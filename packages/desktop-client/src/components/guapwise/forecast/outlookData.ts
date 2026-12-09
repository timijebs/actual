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
      /** The first real account that goes below zero, with the day. */
      dip: { account: OutlookAccount; date: string; isNow: boolean } | null;
      /** Where the real accounts are lowest, when none goes below zero. */
      lowest: { account: OutlookAccount; balance: number; date: string };
      /**
       * Inside a forecast: all the money together with the expected money
       * counted, as that sits in its own account.
       */
      together: {
        belowOn: string | null;
        isNow: boolean;
        lowest: { balance: number; date: string };
      } | null;
    };

/**
 * What to tell the person: the first account that runs short, or else where
 * the accounts are lowest. In a forecast, one more fact: whether the money
 * together stays above zero once the expected money is counted.
 */
export function summarizeOutlook(
  outlook: Outlook,
  accountIds?: string[] | null,
): OutlookSummary {
  const inScope = outlook.accounts.filter(
    account => !accountIds || accountIds.includes(account.id),
  );
  const real = inScope.filter(account => !isExpectedAccount(account));
  if (real.length === 0 || outlook.rows.length === 0) {
    return { kind: 'none' };
  }

  const dipping = real
    .filter(account => account.firstBelowZero != null)
    .sort((a, b) => a.firstBelowZero!.localeCompare(b.firstBelowZero!));
  const lowestAccount = real.reduce((low, account) =>
    account.lowest.balance < low.lowest.balance ? account : low,
  );

  let together: Extract<OutlookSummary, { kind: 'summary' }>['together'] = null;
  if (inScope.some(account => isExpectedAccount(account))) {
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
    together = { belowOn, isNow: belowOn === outlook.startDate, lowest };
  }

  return {
    kind: 'summary',
    dip:
      dipping.length > 0
        ? {
            account: dipping[0],
            date: dipping[0].firstBelowZero!,
            isNow: dipping[0].firstBelowZero === outlook.startDate,
          }
        : null,
    lowest: {
      account: lowestAccount,
      balance: lowestAccount.lowest.balance,
      date: lowestAccount.lowest.date,
    },
    together,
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
