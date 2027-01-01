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
import { inBudgetCurrency } from '#server/budget/guapwise-exchange';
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
   * outlook then leaves that occurrence out, so the same pay is not counted
   * twice.
   */
  scheduleId: string | null;
};

export type ForecastArrival = {
  date: string;
  amount: number;
  payee: string;
  account: string;
};

/** Expected money and the occurrence of the schedule it was added from. */
export type ScheduleLink = { scheduleId: string; date: string };

/** Who a payment in a saved forecast went to, and for what. */
type RecipeDetails = {
  amount: number;
  payeeName: string;
  category: string | null;
  notes: string | null;
  /**
   * A transfer: the other account (null: Expected money). Only one side
   * is kept; the other is made again with it.
   */
  transferTo?: string | null;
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
    /** The day the schedule had for it; older forecasts do not have it. */
    scheduleDate?: string;
  }>;
  budgets: Array<{ month: string; category: string; amount: number }>;
  buffered: Array<{ month: string; amount: number }>;
  transactions: Array<
    RecipeDetails & {
      accountId: string;
      date: string;
      /** The parts of a payment split over categories. */
      parts?: RecipeDetails[];
    }
  >;
  /** What the person wrote about this forecast. */
  notes?: string;
};

export type ForecastStatus = {
  active: boolean;
  name: string | null;
  notes?: string;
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
  notes: string;
  savedId: string | null;
  expectedIds: string[];
  /** The Expected money account in the copy, made on first use. */
  accountId: string | null;
  arrivals: Record<string, ForecastArrival>;
  /** Inflow id -> the scheduled inflow it was added from. */
  scheduleLinks: Record<string, ScheduleLink>;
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
  notes,
  savedId,
}: {
  name: string | null;
  notes: string;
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
    notes,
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
      notes: recipe?.notes ?? '',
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
}: { save?: { name: string; notes?: string } | null } = {}): Promise<{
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
      if (save.notes !== undefined && state) {
        state.notes = save.notes;
      }
      recipe = await buildRecipe(save.name);
    }
    const keptPrefs = changedKeptPrefs();
    await closeCopy();
    await clearDraft();

    // Targets set in a forecast are kept, as if set in the real budget.
    if (keptPrefs.length > 0) {
      await batchMessages(async () => {
        for (const pref of keptPrefs) {
          await db.update('preferences', pref);
        }
      });
    }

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

/**
 * Settings changed in the forecast that are not part of the pretend money:
 * targets. They are kept when the forecast closes, so a target set in a
 * forecast is set for real too.
 */
const KEPT_PREF_PREFIXES = ['guapwise-target-'];

function changedKeptPrefs(): Array<{ id: string; value: string }> {
  if (!state) {
    return [];
  }
  const where = KEPT_PREF_PREFIXES.map(() => 'id LIKE ?').join(' OR ');
  const params = KEPT_PREF_PREFIXES.map(prefix => prefix + '%');
  const real = new Map(
    realRows<{ id: string; value: string | null }>(
      `SELECT id, value FROM preferences WHERE ${where}`,
      params,
    ).map(row => [row.id, row.value ?? '']),
  );
  return copyRows<{ id: string; value: string | null }>(
    `SELECT id, value FROM preferences WHERE ${where}`,
    params,
  )
    .map(row => ({ id: row.id, value: row.value ?? '' }))
    .filter(row => real.get(row.id) !== row.value);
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
  // Undo can take the account away again; then a live one is found or made.
  const alive = state.accountId
    ? copyRows<{ id: string }>(
        'SELECT id FROM accounts WHERE id = ? AND tombstone = 0',
        [state.accountId],
      )[0]
    : null;
  if (alive) {
    return alive.id;
  }
  const pretend = pretendAccountIds();
  const existing = pretend.length
    ? copyRows<{ id: string }>(
        `SELECT id FROM accounts WHERE tombstone = 0 AND name = ?
           AND id IN (${pretend.map(() => '?').join(',')}) LIMIT 1`,
        [EXPECTED_MONEY_ACCOUNT, ...pretend],
      )[0]
    : null;
  if (existing) {
    state.accountId = existing.id;
    return existing.id;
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
  scheduleDate,
  keepSign = false,
}: {
  amount: number;
  date?: string;
  label?: string;
  accountId?: string | null;
  scheduleId?: string | null;
  /** The day the schedule has for this money, when `date` is another one. */
  scheduleDate?: string;
  /** Replaying a saved forecast: money taken out of Expected money stays out. */
  keepSign?: boolean;
}): Promise<ForecastStatus | { error: string }> {
  if (!state) {
    return { error: 'not-in-forecast' };
  }
  if (!Number.isFinite(amount) || amount === 0) {
    return { error: 'no-amount' };
  }
  const id = uuid();
  const day = date ?? monthUtils.currentDay();
  await batchMessages(async () => {
    const account = accountId ?? (await ensureExpectedAccount());
    const payee = await payeeIdFor(label?.trim() || EXPECTED_MONEY_ACCOUNT);
    await batchUpdateTransactions({
      added: [
        {
          id,
          account,
          amount: Math.round(keepSign ? amount : Math.abs(amount)),
          date: day,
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
    state.scheduleLinks[id] = { scheduleId, date: scheduleDate ?? day };
  }
  await saveDraftSoon();
  return getForecastStatus();
}

/** Accounts that exist only in the forecast: Expected money. */
function pretendAccountIds(): string[] {
  if (!state) {
    return [];
  }
  const real = new Set(
    realRows<{ id: string }>('SELECT id FROM accounts').map(row => row.id),
  );
  return copyRows<{ id: string }>('SELECT id FROM accounts WHERE tombstone = 0')
    .map(row => row.id)
    .filter(id => !real.has(id));
}

/**
 * The expected money in the forecast, read from the copy itself so undo and
 * redo can never lose any: everything in Expected money (except transfers
 * out of it, kept with the other side), and money added with `addInflow`
 * that was put straight into a real account.
 */
function inflowIds(): string[] {
  if (!state) {
    return [];
  }
  const pretend = pretendAccountIds();
  const ids = state.expectedIds;
  if (pretend.length === 0 && ids.length === 0) {
    return [];
  }
  const inPretend = pretend.length
    ? `t.acct IN (${pretend.map(() => '?').join(',')})`
    : '0';
  const inIds = ids.length ? `t.id IN (${ids.map(() => '?').join(',')})` : '0';
  return copyRows<{ id: string }>(
    `SELECT t.id FROM transactions t
     LEFT JOIN payee_mapping pm ON pm.id = t.description
     LEFT JOIN payees p ON p.id = pm.targetId
     WHERE t.tombstone = 0 AND COALESCE(t.isChild, 0) = 0
       AND ((${inPretend} AND p.transfer_acct IS NULL) OR ${inIds})`,
    [...pretend, ...ids],
  ).map(row => row.id);
}

/** The Expected money account of the open forecast, if it has one yet. */
export function getExpectedAccountId(): string | null {
  return state?.accountId ?? null;
}

/**
 * Scheduled inflows that expected money was added from, one per inflow. Only
 * for money that is still there: Undo can take it away again.
 */
export function getScheduleLinks(): ScheduleLink[] {
  const links = state?.scheduleLinks ?? {};
  return inflowIds().flatMap(id => links[id] ?? []);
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
  if (!state || !inflowIds().includes(id)) {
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
  const ids = inflowIds();
  const pretend = new Set(pretendAccountIds());
  if (ids.length > 0) {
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
       WHERE t.tombstone = 0 AND t.id IN (${ids.map(() => '?').join(',')})
       ORDER BY t.date, t.sort_order`,
      ids,
    );
    for (const row of rows) {
      inflows.push({
        id: row.id,
        amount: row.amount,
        date: db.fromDateRepr(row.date),
        label: row.payeeName || EXPECTED_MONEY_ACCOUNT,
        accountId: pretend.has(row.acct) ? null : row.acct,
        accountName: row.accountName ?? EXPECTED_MONEY_ACCOUNT,
        arrived: state.arrivals[row.id] ?? null,
        scheduleId: state.scheduleLinks[row.id]?.scheduleId ?? null,
      });
    }
  }
  return {
    active: true,
    name: state.name,
    notes: state.notes,
    savedId: state.savedId,
    inflows,
    inflowTotal: inflows.reduce(
      (sum, inflow) =>
        sum +
        (inflow.accountId == null
          ? inflow.amount
          : inBudgetCurrency(inflow.accountId, inflow.amount, inflow.date)),
      0,
    ),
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
    scheduleDate: current.scheduleLinks[inflow.id]?.date,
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
  const inflowSet = new Set(status.inflows.map(inflow => inflow.id));
  const rows = copyRows<{
    id: string;
    acct: string;
    date: number;
    amount: number;
    payeeName: string | null;
    transferAcct: string | null;
    transferId: string | null;
    category: string | null;
    notes: string | null;
    isParent: number;
    parentId: string | null;
  }>(
    `SELECT t.id, t.acct, t.date, t.amount, p.name AS payeeName,
            p.transfer_acct AS transferAcct, t.transferred_id AS transferId,
            t.category, t.notes, t.isParent,
            CASE WHEN t.isChild = 1 THEN t.parent_id END AS parentId
     FROM transactions t
     LEFT JOIN payee_mapping pm ON pm.id = t.description
     LEFT JOIN payees p ON p.id = pm.targetId
     WHERE t.tombstone = 0
     ORDER BY t.sort_order DESC`,
  ).filter(row => !realIds.has(row.id) && realAccounts.has(row.acct));
  const details = (row: (typeof rows)[number]): RecipeDetails => ({
    amount: row.amount,
    payeeName: row.transferAcct ? '' : (row.payeeName ?? ''),
    category: row.category,
    notes: row.notes,
    ...(row.transferAcct
      ? {
          transferTo: realAccounts.has(row.transferAcct)
            ? row.transferAcct
            : null,
        }
      : {}),
  });
  const partsOf = new Map<string, typeof rows>();
  for (const row of rows) {
    if (row.parentId) {
      partsOf.set(row.parentId, [...(partsOf.get(row.parentId) ?? []), row]);
    }
  }
  // The other side of a transfer inside a split comes back with its part
  const partIds = new Set([...partsOf.values()].flat().map(row => row.id));
  const transactions = rows
    .filter(
      row =>
        !row.parentId &&
        !inflowSet.has(row.id) &&
        !(row.transferId && partIds.has(row.transferId)) &&
        // A transfer between two real accounts is kept once, from the side
        // the money leaves; the other side is made again with it.
        !(
          row.transferAcct &&
          realAccounts.has(row.transferAcct) &&
          row.amount > 0
        ),
    )
    .map(row => ({
      accountId: row.acct,
      date: db.fromDateRepr(row.date),
      ...details(row),
      ...(row.isParent
        ? { parts: (partsOf.get(row.id) ?? []).map(details) }
        : {}),
    }));

  return {
    id: current.savedId ?? uuid(),
    name,
    notes: current.notes,
    savedAt: new Date().toISOString(),
    inflows,
    budgets,
    buffered,
    transactions,
  };
}

/** The last month the open forecast changes anything in, or null. */
export async function getForecastLastMonth(): Promise<string | null> {
  if (!state) {
    return null;
  }
  const { inflows, budgets, buffered, transactions } = await buildRecipe('');
  const months = [
    ...inflows.map(inflow => inflow.date.slice(0, 7)),
    ...budgets.map(budget => budget.month),
    ...buffered.map(({ month }) => month),
    ...transactions.map(transaction => transaction.date.slice(0, 7)),
  ];
  return months.sort().at(-1) ?? null;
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
      keepSign: true,
      amount: inflow.amount,
      date: inflow.date,
      label: inflow.label,
      accountId:
        inflow.accountId && accounts.has(inflow.accountId)
          ? inflow.accountId
          : null,
      scheduleId: inflow.scheduleId ?? null,
      scheduleDate: inflow.scheduleDate,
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

  const payeeFor = async (row: RecipeDetails) => {
    if (row.transferTo !== undefined) {
      const other =
        row.transferTo === null
          ? await ensureExpectedAccount()
          : accounts.has(row.transferTo)
            ? row.transferTo
            : null;
      const transferPayee = other
        ? copyRows<{ id: string }>(
            'SELECT id FROM payees WHERE transfer_acct = ? AND tombstone = 0',
            [other],
          )[0]
        : null;
      if (transferPayee) {
        return transferPayee.id;
      }
    }
    return row.payeeName ? await payeeIdFor(row.payeeName) : undefined;
  };
  const added: TransactionEntity[] = [];
  for (const row of recipe.transactions) {
    if (!accounts.has(row.accountId)) {
      continue;
    }
    const entity = async (part: RecipeDetails): Promise<TransactionEntity> => ({
      id: uuid(),
      account: row.accountId,
      date: row.date,
      amount: part.amount,
      payee: await payeeFor(part),
      category:
        part.category && categories.has(part.category)
          ? part.category
          : undefined,
      notes: part.notes ?? undefined,
      cleared: false,
    });
    const transaction = await entity(row);
    if (!row.parts?.length) {
      added.push(transaction);
      continue;
    }
    added.push({ ...transaction, is_parent: true });
    for (const [index, part] of row.parts.entries()) {
      added.push({
        ...(await entity(part)),
        is_child: true,
        parent_id: transaction.id,
        sort_order: -1 - index,
      });
    }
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
  const pairs: Array<{
    inflowId: string;
    realId: string;
    amountApart: number;
    daysApart: number;
    arrival: ForecastArrival;
  }> = [];
  for (const id of inflowIds()) {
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
    for (const match of realRows<{
      id: string;
      date: number;
      amount: number;
      payee: string | null;
      account: string;
    }>(
      `SELECT t.id, t.date, t.amount, p.name AS payee, a.name AS account
       FROM transactions t
       JOIN accounts a ON a.id = t.acct
       LEFT JOIN payees p ON p.id = t.description
       WHERE t.tombstone = 0 AND t.isChild = 0 AND a.offbudget = 0
         AND a.tombstone = 0 AND p.transfer_acct IS NULL
         AND t.amount BETWEEN ? AND ? AND t.date BETWEEN ? AND ?`,
      [low, high, from, to],
    )) {
      const date = db.fromDateRepr(match.date);
      pairs.push({
        inflowId: id,
        realId: match.id,
        amountApart: Math.abs(match.amount - inflow.amount),
        daysApart: Math.abs(monthUtils.differenceInCalendarDays(date, day)),
        arrival: {
          date,
          amount: match.amount,
          payee: match.payee ?? '',
          account: match.account,
        },
      });
    }
  }
  // The closest pairs first; one payment is the arrival of one amount only
  pairs.sort(
    (a, b) => a.amountApart - b.amountApart || a.daysApart - b.daysApart,
  );
  const used = new Set<string>();
  for (const { inflowId, realId, arrival } of pairs) {
    if (!state.arrivals[inflowId] && !used.has(realId)) {
      state.arrivals[inflowId] = arrival;
      used.add(realId);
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
  Array<{ id: string; name: string; notes: string; savedAt: string }>
> {
  const rows = realRows<{ id: string; value: string }>(
    `SELECT id, value FROM preferences WHERE id LIKE ?`,
    [SAVED_FORECAST_PREFIX + '%'],
  );
  const list: Array<{
    id: string;
    name: string;
    notes: string;
    savedAt: string;
  }> = [];
  for (const row of rows) {
    if (!row.value) {
      continue;
    }
    try {
      const recipe = JSON.parse(row.value) as ForecastRecipe;
      list.push({
        id: recipe.id,
        name: recipe.name,
        notes: recipe.notes ?? '',
        savedAt: recipe.savedAt,
      });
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
  notes,
  remove,
}: {
  id: string;
  name?: string;
  notes?: string;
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
      : JSON.stringify({
          ...recipe,
          name: name ?? recipe.name,
          notes: notes ?? recipe.notes ?? '',
        }),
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
