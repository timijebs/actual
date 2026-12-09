// GuapWise forecast mode: a private copy of the budget, kept in memory.
//
// Switching on copies the open budget's database into memory, points the
// engine at the copy and turns syncing off. Everything the person does in
// a forecast (expected money, assigning, pretend spending) lands in the
// copy only. Switching off points the engine back at the real budget,
// which was never written to, and throws the copy away. A saved forecast
// keeps only its differences from the real budget, and is replayed on a
// fresh copy when opened again, so it stays current.
import { v4 as uuid } from 'uuid';

import * as asyncStorage from '#platform/server/asyncStorage';
import * as connection from '#platform/server/connection';
import * as fs from '#platform/server/fs';
import * as sqlite from '#platform/server/sqlite';
import type { Database } from '#platform/server/sqlite';
import { setBudget, setBuffer } from '#server/budget/actions';
import * as budget from '#server/budget/base';
import * as db from '#server/db';
import * as mappings from '#server/db/mappings';
import { runMutator } from '#server/mutators';
import * as prefs from '#server/prefs';
import * as sheet from '#server/sheet';
import { batchMessages, scheduleFullSync, setSyncingMode } from '#server/sync';
import { batchUpdateTransactions } from '#server/transactions';
import * as rules from '#server/transactions/transaction-rules';
import { clearUndo, getUndoHistory, setUndoHistory } from '#server/undo';
import * as monthUtils from '#shared/months';
import type { TransactionEntity } from '#types/models';

/** What the person calls the account expected money lands in. */
export const EXPECTED_MONEY_ACCOUNT = 'Expected money';

/** Synced preference a saved forecast is kept under, plus its id. */
export const SAVED_FORECAST_PREFIX = 'guapwise-forecast-';

export type ForecastInflow = {
  /** The transaction in the copy. */
  id: string;
  amount: number;
  date: string;
  label: string;
  /** Null: the Expected money account. */
  accountId: string | null;
  accountName: string;
  /** A real transaction that looks like this money arriving. */
  arrived: ForecastArrival | null;
  /**
   * Set when the money was added from a scheduled inflow: the balance
   * outlook then leaves that schedule's next occurrence out, so the same
   * pay is not counted twice.
   */
  scheduleId: string | null;
};

export type ForecastArrival = {
  date: string;
  amount: number;
  payee: string;
  account: string;
};

/** What a saved forecast keeps: its differences from the real budget. */
export type ForecastRecipe = {
  id: string;
  name: string;
  savedAt: string;
  inflows: Array<{
    amount: number;
    date: string;
    label: string;
    accountId: string | null;
    scheduleId?: string | null;
  }>;
  budgets: Array<{ month: string; category: string; amount: number }>;
  buffered: Array<{ month: string; amount: number }>;
  transactions: Array<{
    accountId: string;
    date: string;
    amount: number;
    payeeName: string;
    category: string | null;
    notes: string | null;
  }>;
};

export type ForecastStatus = {
  active: boolean;
  name: string | null;
  savedId: string | null;
  inflows: ForecastInflow[];
  inflowTotal: number;
  /** How long the last switch took, in milliseconds. */
  switchMs: number | null;
};

type ForecastState = {
  realDb: Database;
  memDb: Database;
  prevSyncMode: ReturnType<typeof setSyncingMode>;
  prefsSnapshot: ReturnType<typeof prefs.getPrefs>;
  undoSnapshot: ReturnType<typeof getUndoHistory>;
  name: string | null;
  savedId: string | null;
  expectedIds: string[];
  /** The Expected money account in the copy, made on first use. */
  accountId: string | null;
  arrivals: Record<string, ForecastArrival>;
  /** Inflow id -> the scheduled inflow it was added from. */
  scheduleLinks: Record<string, string>;
};

let state: ForecastState | null = null;
let lastSwitchMs: number | null = null;
// Switches run one at a time
let switching: Promise<unknown> = Promise.resolve();

function queued<T>(fn: () => Promise<T>): Promise<T> {
  const run = switching.then(fn, fn);
  switching = run.catch(() => undefined);
  return run;
}

export function isForecastActive(): boolean {
  return state != null;
}

/** The real budget's database, also while a forecast is open. */
export function getRealDatabase(): Database | null {
  return state ? state.realDb : db.getDatabase();
}

/**
 * Points the engine at another database and rebuilds what it keeps in
 * memory from it: the spreadsheet (from the saved cache when it is
 * current), payee and category mappings and rules.
 */
async function pointEngineAt(target: Database, { inForecast = false }) {
  await sheet.waitOnSpreadsheet();
  db.setDatabase(target);
  await sheet.reloadSpreadsheet(db, { sameDbCache: inForecast });
  const row = await db.first<Pick<db.DbPreference, 'value'>>(
    'SELECT value from preferences WHERE id = ?',
    ['budgetType'],
  );
  sheet.get().meta().budgetType = (row?.value ??
    'envelope') as prefs.BudgetType;
  await budget.createAllBudgets();
  await mappings.loadMappings();
  await rules.loadRules();
  await sheet.waitOnSpreadsheet();
}

const ALL_TABLES = [
  'transactions',
  'accounts',
  'categories',
  'category_groups',
  'category_mapping',
  'payees',
  'payee_mapping',
  'schedules',
  'rules',
  'notes',
  'preferences',
  'zero_budgets',
  'zero_budget_months',
  'reflect_budgets',
  'tags',
];

/** Every open screen reloads what it shows. */
function refreshEverything() {
  connection.send('sync-event', { type: 'success', tables: ALL_TABLES });
}

/**
 * The real budget as it is saved. The file is read where there is one, like
 * a backup does, in step with every change in progress: exporting the open
 * database would reopen it, and on the web that resets its settings.
 */
async function readBudgetBytes(realDb: Database): Promise<Uint8Array> {
  const path = db.getDatabasePath();
  if (path) {
    return runMutator(() => fs.readFile(path, 'binary'));
  }
  return sqlite.exportDatabase(realDb);
}

async function openCopy({
  name,
  savedId,
}: {
  name: string | null;
  savedId: string | null;
}) {
  const realDb = db.getDatabase();
  if (!realDb) {
    throw new Error('No budget is open');
  }
  await sheet.waitOnSpreadsheet();
  const bytes = await readBudgetBytes(realDb);
  const memDb = await sqlite.openDatabase(bytes);

  const prevSyncMode = setSyncingMode('disabled');
  const current = prefs.getPrefs();
  const prefsSnapshot = current ? { ...current } : current;
  prefs.pausePrefsWrites(true);
  const undoSnapshot = getUndoHistory();

  state = {
    realDb,
    memDb,
    prevSyncMode,
    prefsSnapshot,
    undoSnapshot,
    name,
    savedId,
    expectedIds: [],
    accountId: null,
    arrivals: {},
    scheduleLinks: {},
  };

  try {
    await pointEngineAt(memDb, { inForecast: true });
  } catch (error) {
    await closeCopy();
    throw error;
  }
  clearUndo();
}

async function closeCopy() {
  if (!state) {
    return;
  }
  const current = state;
  state = null;

  await sheet.waitOnSpreadsheet();
  await pointEngineAt(current.realDb, { inForecast: false });
  sqlite.closeDatabase(current.memDb);
  await db.loadClock();

  prefs.restorePrefs(current.prefsSnapshot);
  prefs.pausePrefsWrites(false);
  setUndoHistory(current.undoSnapshot);
  setSyncingMode(current.prevSyncMode as Parameters<typeof setSyncingMode>[0]);
}

/** Switches forecast mode on, optionally opening a saved forecast. */
export function startForecast({
  savedId,
  draft,
}: { savedId?: string | null; draft?: boolean } = {}): Promise<
  ForecastStatus | { error: string }
> {
  return queued(async () => {
    if (state) {
      return getForecastStatus();
    }
    const started = performance.now();

    let recipe: ForecastRecipe | null = null;
    if (savedId) {
      recipe = await readSavedForecast(savedId);
      if (!recipe) {
        return { error: 'not-found' };
      }
    } else if (draft) {
      recipe = await readDraft();
    }

    await openCopy({
      name: recipe?.name ?? null,
      savedId: savedId ?? recipe?.id ?? null,
    });

    if (recipe) {
      await replayRecipe(recipe);
    }

    lastSwitchMs = Math.round(performance.now() - started);
    refreshEverything();
    return getForecastStatus();
  });
}

/**
 * Switches forecast mode off. With `save`, keeps the forecast's
 * differences from the real budget under that name first.
 */
export function stopForecast({
  save,
}: { save?: { name: string } | null } = {}): Promise<{
  savedId: string | null;
  switchMs: number;
}> {
  return queued(async () => {
    if (!state) {
      return { savedId: null, switchMs: 0 };
    }
    const started = performance.now();

    let recipe: ForecastRecipe | null = null;
    if (save) {
      recipe = await buildRecipe(save.name);
    }
    await closeCopy();
    await clearDraft();

    if (recipe) {
      await db.update('preferences', {
        id: SAVED_FORECAST_PREFIX + recipe.id,
        value: JSON.stringify(recipe),
      });
    }

    lastSwitchMs = Math.round(performance.now() - started);
    refreshEverything();
    void scheduleFullSync();
    return { savedId: recipe?.id ?? null, switchMs: lastSwitchMs };
  });
}

/** Closes an open forecast without saving, before the budget closes. */
export async function discardForecastIfActive() {
  if (state) {
    await stopForecast({ save: null });
  }
}

function categoryForIncome(): string | null {
  const row = db.firstSync<{ id: string }>(
    `SELECT c.id FROM categories c
     LEFT JOIN category_groups g ON g.id = c.cat_group
     WHERE c.tombstone = 0 AND c.is_income = 1
     ORDER BY (c.name = 'Starting Balances'), g.sort_order, c.sort_order
     LIMIT 1`,
  );
  return row?.id ?? null;
}

async function ensureExpectedAccount(): Promise<string> {
  if (!state) {
    throw new Error('Forecast mode is off');
  }
  if (state.accountId) {
    return state.accountId;
  }
  const id = await db.insertAccount({
    name: EXPECTED_MONEY_ACCOUNT,
    offbudget: 0,
    closed: 0,
  });
  await db.insertPayee({ name: '', transfer_acct: id });
  state.accountId = id;
  return id;
}

async function payeeIdFor(name: string): Promise<string> {
  const existing = await db.getPayeeByName(name);
  if (existing) {
    return existing.id;
  }
  return db.insertPayee({ name });
}

/** Adds money the person expects. Only possible in a forecast. */
export async function addInflow({
  amount,
  date,
  label,
  accountId = null,
  scheduleId = null,
}: {
  amount: number;
  date?: string;
  label?: string;
  accountId?: string | null;
  scheduleId?: string | null;
}): Promise<ForecastStatus | { error: string }> {
  if (!state) {
    return { error: 'not-in-forecast' };
  }
  if (!Number.isFinite(amount) || amount === 0) {
    return { error: 'no-amount' };
  }
  const id = uuid();
  await batchMessages(async () => {
    const account = accountId ?? (await ensureExpectedAccount());
    const payee = await payeeIdFor(label?.trim() || EXPECTED_MONEY_ACCOUNT);
    await batchUpdateTransactions({
      added: [
        {
          id,
          account,
          amount: Math.round(Math.abs(amount)),
          date: date ?? monthUtils.currentDay(),
          payee,
          category: categoryForIncome() ?? undefined,
          cleared: false,
        },
      ],
      learnCategories: false,
    });
  });
  state.expectedIds.push(id);
  if (scheduleId) {
    state.scheduleLinks[id] = scheduleId;
  }
  await saveDraftSoon();
  return getForecastStatus();
}

/** The Expected money account of the open forecast, if it has one yet. */
export function getExpectedAccountId(): string | null {
  return state?.accountId ?? null;
}

/** Scheduled inflows that expected money was added from, one per inflow. */
export function getScheduleLinks(): string[] {
  return state ? Object.values(state.scheduleLinks) : [];
}

/** Changes or removes money added with `addInflow`. */
export async function updateInflow({
  id,
  amount,
  date,
  label,
  accountId,
  remove,
}: {
  id: string;
  amount?: number;
  date?: string;
  label?: string;
  accountId?: string | null;
  remove?: boolean;
}): Promise<ForecastStatus | { error: string }> {
  if (!state || !state.expectedIds.includes(id)) {
    return { error: 'not-found' };
  }
  if (remove) {
    await batchUpdateTransactions({ deleted: [{ id }] });
    state.expectedIds = state.expectedIds.filter(other => other !== id);
    delete state.arrivals[id];
    delete state.scheduleLinks[id];
  } else {
    const change: Record<string, unknown> = { id };
    if (amount != null && Number.isFinite(amount) && amount !== 0) {
      change.amount = Math.round(Math.abs(amount));
    }
    if (date) {
      change.date = date;
    }
    if (label !== undefined) {
      change.payee = await payeeIdFor(label.trim() || EXPECTED_MONEY_ACCOUNT);
    }
    if (accountId !== undefined) {
      change.account = accountId ?? (await ensureExpectedAccount());
    }
    await batchUpdateTransactions({
      updated: [change as { id: string }],
      learnCategories: false,
    });
  }
  await saveDraftSoon();
  return getForecastStatus();
}

export async function getForecastStatus(): Promise<ForecastStatus> {
  if (!state) {
    return {
      active: false,
      name: null,
      savedId: null,
      inflows: [],
      inflowTotal: 0,
      switchMs: lastSwitchMs,
    };
  }
  const inflows: ForecastInflow[] = [];
  if (state.expectedIds.length > 0) {
    const rows = await db.all<{
      id: string;
      amount: number;
      date: number;
      acct: string;
      accountName: string;
      payeeName: string | null;
    }>(
      `SELECT t.id, t.amount, t.date, t.acct, a.name AS accountName,
              p.name AS payeeName
       FROM transactions t
       LEFT JOIN accounts a ON a.id = t.acct
       LEFT JOIN payees p ON p.id = t.description
       WHERE t.tombstone = 0 AND t.id IN (${state.expectedIds
         .map(() => '?')
         .join(',')})
       ORDER BY t.date, t.sort_order`,
      state.expectedIds,
    );
    for (const row of rows) {
      inflows.push({
        id: row.id,
        amount: row.amount,
        date: db.fromDateRepr(row.date),
        label: row.payeeName || EXPECTED_MONEY_ACCOUNT,
        accountId: row.acct === state.accountId ? null : row.acct,
        accountName: row.accountName ?? EXPECTED_MONEY_ACCOUNT,
        arrived: state.arrivals[row.id] ?? null,
        scheduleId: state.scheduleLinks[row.id] ?? null,
      });
    }
  }
  return {
    active: true,
    name: state.name,
    savedId: state.savedId,
    inflows,
    inflowTotal: inflows.reduce((sum, inflow) => sum + inflow.amount, 0),
    switchMs: lastSwitchMs,
  };
}

// Saved forecasts

function realRows<T>(sql: string, params: Array<string | number> = []): T[] {
  if (!state) {
    return db.runQuery<T>(sql, params, true);
  }
  return sqlite.runQuery<T>(state.realDb, sql, params, true);
}

function copyRows<T>(sql: string, params: Array<string | number> = []): T[] {
  return db.runQuery<T>(sql, params, true);
}

function monthFromNumber(month: number): string {
  const text = String(month);
  return `${text.slice(0, 4)}-${text.slice(4, 6)}`;
}

/** The forecast's differences from the real budget. */
export async function buildRecipe(name: string): Promise<ForecastRecipe> {
  if (!state) {
    throw new Error('Forecast mode is off');
  }
  const current = state;

  const realBudgets = new Map(
    realRows<{ id: string; amount: number }>(
      'SELECT id, amount FROM zero_budgets',
    ).map(row => [row.id, row.amount ?? 0]),
  );
  const budgets = copyRows<{
    id: string;
    month: number;
    category: string;
    amount: number;
  }>('SELECT id, month, category, amount FROM zero_budgets')
    .filter(row => (row.amount ?? 0) !== (realBudgets.get(row.id) ?? 0))
    .map(row => ({
      month: monthFromNumber(row.month),
      category: row.category,
      amount: row.amount ?? 0,
    }));

  const realBuffered = new Map(
    realRows<{ id: string; buffered: number }>(
      'SELECT id, buffered FROM zero_budget_months',
    ).map(row => [row.id, row.buffered ?? 0]),
  );
  const buffered = copyRows<{ id: string; buffered: number }>(
    'SELECT id, buffered FROM zero_budget_months',
  )
    .filter(row => (row.buffered ?? 0) !== (realBuffered.get(row.id) ?? 0))
    .map(row => ({ month: row.id, amount: row.buffered ?? 0 }));

  const status = await getForecastStatus();
  const inflows = status.inflows.map(inflow => ({
    amount: inflow.amount,
    date: inflow.date,
    label: inflow.label,
    accountId: inflow.accountId,
    scheduleId: inflow.scheduleId,
  }));

  // Pretend spending: transactions made in the forecast, in accounts the
  // real budget has too
  const realIds = new Set(
    realRows<{ id: string }>('SELECT id FROM transactions').map(row => row.id),
  );
  const realAccounts = new Set(
    realRows<{ id: string }>('SELECT id FROM accounts WHERE tombstone = 0').map(
      row => row.id,
    ),
  );
  const transactions = copyRows<{
    id: string;
    acct: string;
    date: number;
    amount: number;
    payeeName: string | null;
    category: string | null;
    notes: string | null;
  }>(
    `SELECT t.id, t.acct, t.date, t.amount, p.name AS payeeName,
            t.category, t.notes
     FROM transactions t LEFT JOIN payees p ON p.id = t.description
     WHERE t.tombstone = 0 AND t.isChild = 0 AND t.isParent = 0`,
  )
    .filter(
      row =>
        !realIds.has(row.id) &&
        !current.expectedIds.includes(row.id) &&
        realAccounts.has(row.acct),
    )
    .map(row => ({
      accountId: row.acct,
      date: db.fromDateRepr(row.date),
      amount: row.amount,
      payeeName: row.payeeName ?? '',
      category: row.category,
      notes: row.notes,
    }));

  return {
    id: current.savedId ?? uuid(),
    name,
    savedAt: new Date().toISOString(),
    inflows,
    budgets,
    buffered,
    transactions,
  };
}

/** Applies a saved forecast's differences to the open copy. */
async function replayRecipe(recipe: ForecastRecipe) {
  if (!state) {
    return;
  }
  const categories = new Set(
    copyRows<{ id: string }>(
      'SELECT id FROM categories WHERE tombstone = 0',
    ).map(row => row.id),
  );
  const accounts = new Set(
    copyRows<{ id: string }>('SELECT id FROM accounts WHERE tombstone = 0').map(
      row => row.id,
    ),
  );

  for (const inflow of recipe.inflows) {
    await addInflow({
      amount: inflow.amount,
      date: inflow.date,
      label: inflow.label,
      accountId:
        inflow.accountId && accounts.has(inflow.accountId)
          ? inflow.accountId
          : null,
      scheduleId: inflow.scheduleId ?? null,
    });
  }

  await batchMessages(async () => {
    for (const row of recipe.budgets) {
      if (categories.has(row.category)) {
        await setBudget({
          category: row.category,
          month: row.month,
          amount: row.amount,
        });
      }
    }
    for (const row of recipe.buffered) {
      await setBuffer(row.month, row.amount);
    }
  });

  const added: TransactionEntity[] = [];
  for (const row of recipe.transactions) {
    if (!accounts.has(row.accountId)) {
      continue;
    }
    added.push({
      id: uuid(),
      account: row.accountId,
      date: row.date,
      amount: row.amount,
      payee: row.payeeName ? await payeeIdFor(row.payeeName) : undefined,
      category:
        row.category && categories.has(row.category) ? row.category : undefined,
      notes: row.notes ?? undefined,
      cleared: false,
    });
  }
  if (added.length > 0) {
    await batchUpdateTransactions({ added, learnCategories: false });
  }

  findArrivals();
}

/**
 * Looks in the real budget for money that already arrived for each
 * expected inflow: about the same amount (within 5%), within 7 days.
 */
function findArrivals() {
  if (!state) {
    return;
  }
  const current = state;
  for (const id of current.expectedIds) {
    const inflow = copyRows<{ amount: number; date: number }>(
      'SELECT amount, date FROM transactions WHERE id = ? AND tombstone = 0',
      [id],
    )[0];
    if (!inflow) {
      continue;
    }
    const day = db.fromDateRepr(inflow.date);
    const from = db.toDateRepr(monthUtils.subDays(day, 7));
    const to = db.toDateRepr(monthUtils.addDays(day, 7));
    const low = Math.floor(inflow.amount * 0.95);
    const high = Math.ceil(inflow.amount * 1.05);
    const match = realRows<{
      date: number;
      amount: number;
      payee: string | null;
      account: string;
    }>(
      `SELECT t.date, t.amount, p.name AS payee, a.name AS account
       FROM transactions t
       JOIN accounts a ON a.id = t.acct
       LEFT JOIN payees p ON p.id = t.description
       WHERE t.tombstone = 0 AND t.isChild = 0 AND a.offbudget = 0
         AND a.tombstone = 0 AND p.transfer_acct IS NULL
         AND t.amount BETWEEN ? AND ? AND t.date BETWEEN ? AND ?
       ORDER BY ABS(t.amount - ?) LIMIT 1`,
      [low, high, from, to, inflow.amount],
    )[0];
    if (match) {
      current.arrivals[id] = {
        date: db.fromDateRepr(match.date),
        amount: match.amount,
        payee: match.payee ?? '',
        account: match.account,
      };
    }
  }
}

async function readSavedForecast(id: string): Promise<ForecastRecipe | null> {
  const row = realRows<{ value: string }>(
    'SELECT value FROM preferences WHERE id = ?',
    [SAVED_FORECAST_PREFIX + id],
  )[0];
  if (!row?.value) {
    return null;
  }
  try {
    return JSON.parse(row.value) as ForecastRecipe;
  } catch {
    return null;
  }
}

/** Saved forecasts, newest first. */
export async function listSavedForecasts(): Promise<
  Array<{ id: string; name: string; savedAt: string }>
> {
  const rows = realRows<{ id: string; value: string }>(
    `SELECT id, value FROM preferences WHERE id LIKE ?`,
    [SAVED_FORECAST_PREFIX + '%'],
  );
  const list: Array<{ id: string; name: string; savedAt: string }> = [];
  for (const row of rows) {
    if (!row.value) {
      continue;
    }
    try {
      const recipe = JSON.parse(row.value) as ForecastRecipe;
      list.push({ id: recipe.id, name: recipe.name, savedAt: recipe.savedAt });
    } catch {
      // Not a forecast
    }
  }
  return list.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

/** Renames or deletes a saved forecast. Only outside a forecast. */
export async function updateSavedForecast({
  id,
  name,
  remove,
}: {
  id: string;
  name?: string;
  remove?: boolean;
}): Promise<{ error?: string }> {
  if (state) {
    return { error: 'in-forecast' };
  }
  const recipe = await readSavedForecast(id);
  if (!recipe) {
    return { error: 'not-found' };
  }
  await db.update('preferences', {
    id: SAVED_FORECAST_PREFIX + id,
    value: remove
      ? ''
      : JSON.stringify({ ...recipe, name: name ?? recipe.name }),
  });
  return {};
}

// Unfinished forecasts: kept outside the budget, so that nothing writes
// to the real budget while a forecast is open

function budgetId(): string | null {
  return (state?.prefsSnapshot ?? prefs.getPrefs())?.id ?? null;
}

async function readDrafts(): Promise<Record<string, ForecastRecipe>> {
  const text = await asyncStorage.getItem('guapwise-forecast-drafts');
  if (!text) {
    return {};
  }
  try {
    return JSON.parse(text) as Record<string, ForecastRecipe>;
  } catch {
    return {};
  }
}

async function writeDraft(recipe: ForecastRecipe | null) {
  const id = budgetId();
  if (!id) {
    return;
  }
  const drafts = await readDrafts();
  if (recipe) {
    drafts[id] = recipe;
  } else {
    delete drafts[id];
  }
  await asyncStorage.setItem(
    'guapwise-forecast-drafts',
    JSON.stringify(drafts),
  );
}

let draftTimer: ReturnType<typeof setTimeout> | null = null;

async function saveDraft() {
  if (!state) {
    return;
  }
  await writeDraft(await buildRecipe(state.name ?? ''));
}

export async function saveDraftSoon() {
  if (draftTimer) {
    clearTimeout(draftTimer);
  }
  draftTimer = setTimeout(() => {
    draftTimer = null;
    void saveDraft();
  }, 1500);
}

async function readDraft(): Promise<ForecastRecipe | null> {
  const id = budgetId();
  return id ? ((await readDrafts())[id] ?? null) : null;
}

async function clearDraft() {
  if (draftTimer) {
    clearTimeout(draftTimer);
    draftTimer = null;
  }
  await writeDraft(null);
}

/** Whether a forecast was left unfinished on this device. */
export async function hasForecastDraft(): Promise<boolean> {
  if (state) {
    return false;
  }
  return (await readDraft()) != null;
}

export async function discardForecastDraft(): Promise<void> {
  await clearDraft();
}
