// GuapWise: bring bank links and saved forecasts over from another budget.
//
// Starting again from a fresh import means a new budget. Its accounts are
// the same as before, so instead of approving every bank again, the links
// of the old budget on this device are copied: an Enable Banking link is
// only the bank's account id, which stays valid until the bank access runs
// out. Saved forecasts come along too, matched to the new categories and
// accounts by name.
import * as fs from '#platform/server/fs';
import * as sqlite from '#platform/server/sqlite';
import type { Database } from '#platform/server/sqlite';
import * as db from '#server/db';
import * as prefs from '#server/prefs';
import { batchMessages } from '#server/sync';

import { findOrCreateBank } from './link';

const FORECAST_PREFIX = 'guapwise-forecast-';
const BANK_LINK_PREFIX = 'guapwise-bank-link-';
/** Per-account bank sync settings, kept with the link. */
const ACCOUNT_PREF_PREFIXES = [
  BANK_LINK_PREFIX,
  'sync-import-pending-',
  'sync-import-notes-',
  'sync-import-transactions-',
  'sync-update-dates-',
  'custom-sync-mappings-',
];

export type CarryOverLink = {
  /** The account in the old budget. */
  id: string;
  name: string;
  institution: string | null;
  /** The account here with the same name, if there is one. */
  matchId: string | null;
};

export type CarryOverSource = {
  id: string;
  name: string;
  links: CarryOverLink[];
  forecasts: number;
};

type OldAccount = {
  id: string;
  name: string;
  account_id: string;
  bank: string | null;
  account_sync_source: string;
};

function sameName(a: string | null | undefined, b: string | null | undefined) {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
}

async function openOther(budgetId: string): Promise<Database | null> {
  const path = fs.join(fs.getBudgetDir(budgetId), 'db.sqlite');
  // Opened where it is, as the app opens a budget: the older browser
  // storage can't hand out a closed database's file as bytes. Only read.
  try {
    return await sqlite.openDatabase(path);
  } catch {
    // Fall back to a copy in memory
  }
  try {
    const bytes = await fs.readFile(path, 'binary');
    return bytes && bytes.length > 0 ? await sqlite.openDatabase(bytes) : null;
  } catch {
    return null;
  }
}

function rows<T>(
  other: Database,
  sql: string,
  params: Array<string | number> = [],
): T[] {
  return sqlite.runQuery<T>(other, sql, params, true);
}

function linkedAccounts(other: Database): OldAccount[] {
  return rows<OldAccount>(
    other,
    `SELECT id, name, account_id, bank, account_sync_source FROM accounts
     WHERE tombstone = 0 AND account_id IS NOT NULL
       AND account_sync_source = 'enableBanking'`,
  );
}

async function accountsHere() {
  return db.all<{ id: string; name: string; account_id: string | null }>(
    `SELECT id, name, account_id FROM accounts
     WHERE tombstone = 0 AND closed = 0`,
  );
}

/** Other budgets on this device with bank links or saved forecasts. */
export async function listCarryOverSources(): Promise<CarryOverSource[]> {
  const currentId = prefs.getPrefs()?.id;
  const here = await accountsHere();
  const names = await fs.listDir(fs.getDocumentDir());
  const sources: CarryOverSource[] = [];
  for (const id of names) {
    if (id === currentId) {
      continue;
    }
    let other: Database | null = null;
    try {
      const metaPath = fs.join(fs.getBudgetDir(id), 'metadata.json');
      if (!(await fs.exists(metaPath))) {
        continue;
      }
      const meta = JSON.parse(await fs.readFile(metaPath)) as {
        budgetName?: string;
      };
      other = await openOther(id);
      if (!other) {
        continue;
      }
      const banks = new Map(
        rows<{ id: string; name: string | null }>(
          other,
          'SELECT id, name FROM banks',
        ).map(bank => [bank.id, bank.name]),
      );
      const links = linkedAccounts(other).map(account => ({
        id: account.id,
        name: account.name,
        institution: (account.bank && banks.get(account.bank)) ?? null,
        matchId:
          here.find(
            mine => !mine.account_id && sameName(mine.name, account.name),
          )?.id ?? null,
      }));
      const forecasts = rows<{ value: string | null }>(
        other,
        'SELECT value FROM preferences WHERE id LIKE ?',
        [FORECAST_PREFIX + '%'],
      ).filter(row => !!row.value).length;
      if (links.length > 0 || forecasts > 0) {
        sources.push({
          id,
          name: meta.budgetName || id,
          links,
          forecasts,
        });
      }
    } catch {
      // A budget that can't be read has nothing to bring over.
    } finally {
      if (other) {
        sqlite.closeDatabase(other);
      }
    }
  }
  return sources;
}

type Recipe = {
  id: string;
  inflows?: Array<{ accountId: string | null; scheduleId?: string | null }>;
  budgets?: Array<{ category: string }>;
  transactions?: Array<{
    accountId: string;
    category: string | null;
    transferTo?: string | null;
  }>;
};

/**
 * Copies the bank links (old account id -> account here) and, with
 * `forecasts`, the saved forecasts. Returns the accounts linked here.
 */
export async function applyCarryOver({
  budgetId,
  accounts,
  forecasts = true,
}: {
  budgetId: string;
  accounts: Record<string, string | null>;
  forecasts?: boolean;
}): Promise<{ linked: string[]; forecasts: number }> {
  const other = await openOther(budgetId);
  if (!other) {
    throw new Error('That budget is not on this device');
  }
  try {
    const old = linkedAccounts(other);
    const banks = new Map(
      rows<{ id: string; name: string | null; bank_id: string }>(
        other,
        'SELECT id, name, bank_id FROM banks',
      ).map(bank => [bank.id, bank]),
    );
    const oldPrefs = new Map(
      rows<{ id: string; value: string | null }>(
        other,
        'SELECT id, value FROM preferences',
      ).map(row => [row.id, row.value]),
    );
    const here = await accountsHere();
    const linked: string[] = [];
    let copiedForecasts = 0;

    await batchMessages(async () => {
      for (const account of old) {
        const targetId = accounts[account.id];
        if (!targetId || !here.some(mine => mine.id === targetId)) {
          continue;
        }
        const oldBank = account.bank ? banks.get(account.bank) : null;
        const bank = await findOrCreateBank(
          { name: oldBank?.name ?? null },
          account.account_id,
        );
        await db.update('accounts', {
          id: targetId,
          account_id: account.account_id,
          bank: bank.id,
          account_sync_source: account.account_sync_source,
        });
        for (const prefix of ACCOUNT_PREF_PREFIXES) {
          const value = oldPrefs.get(prefix + account.id);
          if (value != null) {
            await db.update('preferences', { id: prefix + targetId, value });
          }
        }
        linked.push(targetId);
      }

      if (forecasts) {
        copiedForecasts = await copyForecasts(other, oldPrefs);
      }
    });

    return { linked, forecasts: copiedForecasts };
  } finally {
    sqlite.closeDatabase(other);
  }
}

/** Saved forecasts, with categories and accounts found again by name. */
async function copyForecasts(
  other: Database,
  oldPrefs: Map<string, string | null>,
): Promise<number> {
  const oldCategories = rows<{ id: string; name: string; is_income: number }>(
    other,
    'SELECT id, name, is_income FROM categories WHERE tombstone = 0',
  );
  const oldAccounts = rows<{ id: string; name: string }>(
    other,
    'SELECT id, name FROM accounts WHERE tombstone = 0',
  );
  const categories = await db.all<{
    id: string;
    name: string;
    is_income: number;
  }>('SELECT id, name, is_income FROM categories WHERE tombstone = 0');
  const accounts = await db.all<{ id: string; name: string }>(
    'SELECT id, name FROM accounts WHERE tombstone = 0',
  );
  const categoryFor = (id: string | null) => {
    const was = oldCategories.find(category => category.id === id);
    return was
      ? (categories.find(
          category =>
            sameName(category.name, was.name) &&
            category.is_income === was.is_income,
        )?.id ?? null)
      : null;
  };
  const accountFor = (id: string | null | undefined) => {
    const was = oldAccounts.find(account => account.id === id);
    return was
      ? (accounts.find(account => sameName(account.name, was.name))?.id ?? null)
      : null;
  };

  let copied = 0;
  for (const [key, value] of oldPrefs) {
    if (!key.startsWith(FORECAST_PREFIX) || !value) {
      continue;
    }
    const exists = await db.first<{ id: string }>(
      'SELECT id FROM preferences WHERE id = ? AND value IS NOT NULL AND value != ?',
      [key, ''],
    );
    if (exists) {
      continue;
    }
    let recipe: Recipe;
    try {
      recipe = JSON.parse(value) as Recipe;
    } catch {
      continue;
    }
    const mapped = {
      ...recipe,
      inflows: (recipe.inflows ?? []).map(inflow => ({
        ...inflow,
        accountId: inflow.accountId ? accountFor(inflow.accountId) : null,
        scheduleId: null,
      })),
      budgets: (recipe.budgets ?? [])
        .map(row => ({ ...row, category: categoryFor(row.category) }))
        .filter(row => row.category != null),
      transactions: (recipe.transactions ?? [])
        .map(row => ({
          ...row,
          accountId: accountFor(row.accountId),
          category: categoryFor(row.category),
          ...(row.transferTo !== undefined
            ? { transferTo: row.transferTo ? accountFor(row.transferTo) : null }
            : {}),
        }))
        .filter(row => row.accountId != null),
    };
    await db.update('preferences', { id: key, value: JSON.stringify(mapped) });
    copied++;
  }
  return copied;
}
