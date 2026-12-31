// GuapWise: answers the Budget screen asks for over and over.
//
// The header, the side cards and the category pane each ask for the month's
// totals, and ask again as every number on the screen arrives. Working out
// the scheduled bills behind them runs every bill through the rules, so on a
// large budget those questions kept the app busy for seconds. An answer
// holds until something it depends on changes.
import * as db from '#server/db';
import { app } from '#server/main-app';
import { currentDay } from '#shared/months';

/** Assigning money or writing a note changes none of these answers. */
const UNRELATED_TABLES = new Set([
  'zero_budgets',
  'zero_budget_months',
  'reflect_budgets',
  'notes',
]);

let answers = new Map<string, Promise<unknown>>();
let answeredFrom: ReturnType<typeof db.getDatabase> | null = null;
let answeredOn = '';

export function clearPlanCache() {
  answers = new Map();
}

app.events.on('sync', event => {
  if (
    event.type === 'applied' &&
    event.tables.some(table => !UNRELATED_TABLES.has(table))
  ) {
    clearPlanCache();
  }
});

/**
 * The answer to `key`, worked out once until the budget, the day or anything
 * other than assigned amounts changes. Callers share it: never change it.
 */
export function cachedForPlan<T>(
  key: string,
  work: () => Promise<T>,
): Promise<T> {
  // Another budget, or its forecast copy, is another database
  const database = db.getDatabase();
  const today = currentDay();
  if (database !== answeredFrom || today !== answeredOn) {
    clearPlanCache();
    answeredFrom = database;
    answeredOn = today;
  }
  const known = answers.get(key);
  if (known) return known as Promise<T>;
  const store = answers;
  const answer = work().catch(error => {
    store.delete(key);
    throw error;
  });
  store.set(key, answer);
  return answer;
}
