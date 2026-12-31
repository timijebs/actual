import type { PayeeEntity } from '@actual-app/core/types/models';

export type RecentRow = {
  payee: string | null;
  category: string | null;
  account: string;
};

/** What a payee was last used with: its category and account. */
export type PayeeHabit = { category: string | null; account: string };

/**
 * From recent transactions (newest first): the payees in the order they
 * were last used, and each one's latest category and account.
 */
export function readHabits(rows: readonly RecentRow[]) {
  const habits = new Map<string, PayeeHabit>();
  for (const row of rows) {
    if (row.payee && !habits.has(row.payee)) {
      habits.set(row.payee, { category: row.category, account: row.account });
    }
  }
  return habits;
}

/** Payees to offer: matches for the text typed, or the most recent ones. */
export function suggestPayees(
  payees: readonly PayeeEntity[],
  recentIds: readonly string[],
  text: string,
  limit = 6,
): PayeeEntity[] {
  const usable = payees.filter(payee => !payee.transfer_acct);
  const needle = text.trim().toLowerCase();
  if (!needle) {
    const byId = new Map(usable.map(payee => [payee.id, payee]));
    return (
      recentIds
        .map(id => byId.get(id))
        .filter((payee): payee is PayeeEntity => payee != null)
        // Made by the app when an account is added, never a shop
        .filter(payee => payee.name !== 'Starting Balance')
        .slice(0, limit)
    );
  }
  const rank = new Map(recentIds.map((id, index) => [id, index]));
  return usable
    .filter(payee => payee.name.toLowerCase().includes(needle))
    .sort(
      (a, b) =>
        Number(!a.name.toLowerCase().startsWith(needle)) -
          Number(!b.name.toLowerCase().startsWith(needle)) ||
        (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity),
    )
    .slice(0, limit);
}
