import * as db from '#server/db';

/**
 * What an account already holds, read once for a whole import. Asking the
 * database for each imported transaction walks through the account every time:
 * 7 ms each with years of data, so a bank file with 3,000 lines froze the app
 * for 45 seconds and every bank sync for a few.
 *
 * It only narrows down where to look; the import still decides on a match with
 * its own query.
 */
export async function readMatchCandidates(accountId: string) {
  const rows = await db.all<{
    id: string;
    financial_id: string | null;
    amount: number | null;
    date: number | null;
  }>('SELECT id, financial_id, amount, date FROM transactions WHERE acct = ?', [
    accountId,
  ]);

  const byImportedId = new Map<string, string[]>();
  const byAmount = new Map<number, Array<{ id: string; date: number }>>();
  for (const { id, financial_id, amount, date } of rows) {
    if (financial_id != null) {
      addTo(byImportedId, String(financial_id), id);
    }
    if (date != null) {
      addTo(byAmount, amount ?? 0, { id, date });
    }
  }

  return {
    withImportedId(importedId: string): string[] {
      return byImportedId.get(String(importedId)) ?? [];
    },
    /** Dates as the database keeps them: 20261231. */
    withAmount(amount: number, from: number, to: number): string[] {
      return (byAmount.get(amount) ?? [])
        .filter(({ date }) => date >= from && date <= to)
        .map(({ id }) => id);
    },
  };
}

function addTo<Key, Value>(map: Map<Key, Value[]>, key: Key, value: Value) {
  const known = map.get(key);
  if (known) {
    known.push(value);
  } else {
    map.set(key, [value]);
  }
}
