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
  | {
      kind: 'below';
      account: OutlookAccount;
      /** The first day the account is below zero. */
      date: string;
      /** It already is, today. */
      isNow: boolean;
    }
  | { kind: 'fine'; account: OutlookAccount | null }
  | { kind: 'none' };

/**
 * What to tell the person: the first account to dip below zero, or else the
 * lowest point of the real accounts. Expected money is left out, as it only
 * ever starts at zero.
 */
export function summarizeOutlook(
  outlook: Outlook,
  accountIds?: string[] | null,
): OutlookSummary {
  const accounts = outlook.accounts.filter(
    account =>
      !isExpectedAccount(account) &&
      (!accountIds || accountIds.includes(account.id)),
  );
  if (accounts.length === 0) {
    return { kind: 'none' };
  }
  const dipping = accounts
    .filter(account => account.firstBelowZero != null)
    .sort((a, b) => a.firstBelowZero!.localeCompare(b.firstBelowZero!));
  if (dipping.length > 0) {
    return {
      kind: 'below',
      account: dipping[0],
      date: dipping[0].firstBelowZero!,
      isNow: dipping[0].firstBelowZero === outlook.startDate,
    };
  }
  const lowest = accounts.reduce((low, account) =>
    account.lowest.balance < low.lowest.balance ? account : low,
  );
  return { kind: 'fine', account: lowest };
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
