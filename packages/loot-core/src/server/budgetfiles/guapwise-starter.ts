import * as db from '#server/db';
import { batchMessages } from '#server/sync';
import type { SyncedPrefs } from '#types/prefs';

export type StarterGroup = { name: string; categories: string[] };

export type StarterSetup = {
  /** The spending groups a new budget opens with, in order. */
  groups: StarterGroup[];
  /** How dates and amounts are written, going by the browser. */
  prefs: Pick<
    SyncedPrefs,
    | 'dateFormat'
    | 'numberFormat'
    | 'firstDayOfWeekIdx'
    | 'defaultCurrencyCode'
    | 'currencySymbolPosition'
  >;
};

/**
 * Turns the bare database a budget starts from into something to begin with:
 * Actual's few spending categories make way for the ones the guides talk
 * about. Income stays as it is; the engine counts on it.
 */
export async function applyStarterSetup({ groups, prefs }: StarterSetup) {
  await batchMessages(async () => {
    const old = await db.all<Pick<db.DbCategoryGroup, 'id'>>(
      'SELECT id FROM category_groups WHERE is_income = 0 AND tombstone = 0',
    );
    for (const group of old) {
      await db.deleteCategoryGroup(group);
    }
  });
  for (const group of groups) {
    const groupId = await db.insertCategoryGroup({
      name: group.name,
      is_income: 0,
    });
    for (const name of group.categories) {
      await db.insertCategory(
        { name, cat_group: groupId, is_income: 0 },
        { atEnd: true },
      );
    }
  }
  for (const [id, value] of Object.entries(prefs)) {
    if (value) {
      await db.update('preferences', { id, value });
    }
  }
}
