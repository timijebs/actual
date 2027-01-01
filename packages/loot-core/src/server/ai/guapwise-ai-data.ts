// GuapWise: what every AI tool shares. Reads names and amounts for a
// connected AI, keeps hidden accounts out, and turns what it typed (a name
// or an id) back into the real thing.
import * as db from '#server/db';
import {
  accountCurrency,
  budgetCurrency,
} from '#server/transactions/guapwise-transfer-currency';
import type { AiAccess } from '#shared/guapwise-ai';

/** A mistake the AI can read and fix; anything else is a real error. */
export class AiToolError extends Error {}

/**
 * For steps that are hard to miss once done: says what would happen and
 * changes nothing. The same call with `confirmed` then does it.
 */
export function askFirst(
  would: string,
  details: Record<string, unknown> = {},
): { change: null; result: object } {
  return {
    change: null,
    result: {
      nothing_changed_yet: true,
      after_a_yes: would,
      ...details,
      next: 'Tell the user this and ask. Only after their yes, send the same call again with confirmed: true.',
    },
  };
}

/**
 * Runs a part of the app that refuses in plain words, and passes those on.
 * Anything more special than an Error is a real one.
 */
export async function inWords<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Error && error.constructor === Error) {
      throw new AiToolError(error.message);
    }
    throw error;
  }
}

export const HIDDEN_NAME = 'Hidden account';

export type AiAccount = {
  id: string;
  name: string;
  offbudget: 0 | 1;
  closed: 0 | 1;
  account_sync_source: string | null;
  last_sync: string | null;
  isHidden: boolean;
  /** Its own currency, or the budget's. */
  currency: string;
};

export type AiCategory = {
  id: string;
  name: string;
  group: string;
  isIncome: boolean;
  isHidden: boolean;
};

export type AiContext = {
  access: AiAccess;
  /** The budget's currency code; '' when it has none. */
  currency: string;
  accounts: Map<string, AiAccount>;
  categories: Map<string, AiCategory>;
};

export async function loadContext(access: AiAccess): Promise<AiContext> {
  const currency = await budgetCurrency();
  const hidden = new Set(access.hiddenAccounts);
  const accounts = new Map<string, AiAccount>();
  for (const row of await db.getAccounts()) {
    accounts.set(row.id, {
      id: row.id,
      name: row.name,
      offbudget: row.offbudget,
      closed: row.closed,
      account_sync_source: row.account_sync_source ?? null,
      last_sync: row.last_sync ?? null,
      isHidden: hidden.has(row.id),
      currency: (await accountCurrency(row.id))?.code ?? currency,
    });
  }
  const categories = new Map<string, AiCategory>();
  const rows = await db.all<{
    id: string;
    name: string;
    group_name: string | null;
    is_income: number;
    is_hidden: number;
  }>(
    `SELECT c.id, c.name, g.name AS group_name, c.is_income,
       (IFNULL(c.hidden, 0) = 1 OR IFNULL(g.hidden, 0) = 1) AS is_hidden
     FROM categories c LEFT JOIN category_groups g ON g.id = c.cat_group
     WHERE c.tombstone = 0 ORDER BY g.is_income, g.sort_order, c.sort_order`,
  );
  for (const row of rows) {
    categories.set(row.id, {
      id: row.id,
      name: row.name,
      group: row.group_name ?? '',
      isIncome: row.is_income === 1,
      isHidden: row.is_hidden === 1,
    });
  }
  return { access, currency, accounts, categories };
}

export function visibleAccounts({ accounts }: AiContext): AiAccount[] {
  return [...accounts.values()].filter(account => !account.isHidden);
}

/** SQL that keeps hidden accounts out, with its values. */
export function notHidden({ accounts }: AiContext, column: string) {
  const hidden = [...accounts.values()]
    .filter(account => account.isHidden)
    .map(account => account.id);
  return {
    sql:
      hidden.length > 0
        ? ` AND ${column} NOT IN (${hidden.map(() => '?').join(', ')})`
        : '',
    params: hidden,
  };
}

/** Cents to the amount the AI reads: 1250 is 12.5. */
export function toAmount(cents: number): number {
  return Math.round(cents) / 100;
}

/** The amount the AI wrote to cents, exactly. */
export function toCents(amount: number, what = 'amount'): number {
  const cents = Math.round(amount * 100);
  if (!Number.isSafeInteger(cents) || Math.abs(cents - amount * 100) > 1e-4) {
    throw new AiToolError(`${what} must have at most 2 decimals: ${amount}`);
  }
  return cents;
}

/** An amount in a sentence: "€12.50", or "12.50" with no currency. */
export function money(cents: number, currency: string): string {
  const amount = toAmount(cents);
  try {
    return new Intl.NumberFormat(
      'en-GB',
      currency
        ? { style: 'currency', currency }
        : { minimumFractionDigits: 2, maximumFractionDigits: 2 },
    ).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/** "🛒 Groceries " and "groceries" are the same name. */
function plainName(name: string): string {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, '')
    .replace(/\s+/g, ' ');
}

export function isSameName(a: string, b: string): boolean {
  return plainName(a) !== '' && plainName(a) === plainName(b);
}

export function find<T extends { id: string; name: string }>(
  items: T[],
  wanted: string,
  kind: string,
  describe: (item: T) => string,
): T {
  const byId = items.find(item => item.id === wanted);
  if (byId) return byId;
  const exact = items.filter(item => item.name === wanted);
  const found =
    exact.length > 0
      ? exact
      : items.filter(
          item =>
            plainName(item.name) !== '' &&
            plainName(item.name) === plainName(wanted),
        );
  if (found.length === 1) return found[0];
  if (found.length > 1) {
    throw new AiToolError(
      `Several ${kind} are called "${wanted}". Use the id: ` +
        found.map(item => `${item.id} (${describe(item)})`).join(', '),
    );
  }
  throw new AiToolError(
    `No ${kind} found for "${wanted}". There is: ` +
      items.map(item => item.name).join(', '),
  );
}

export function findAccount(context: AiContext, wanted: string): AiAccount {
  return find(visibleAccounts(context), wanted, 'accounts', account =>
    account.closed ? 'closed' : 'open',
  );
}

export function findCategory(context: AiContext, wanted: string): AiCategory {
  return find(
    [...context.categories.values()],
    wanted,
    'categories',
    category => category.group,
  );
}

/** A category money can be assigned to. */
export function findExpenseCategory(
  context: AiContext,
  wanted: string,
): AiCategory {
  const category = findCategory(context, wanted);
  if (category.isIncome) {
    throw new AiToolError(
      `"${category.name}" is for income: money is not assigned to it.`,
    );
  }
  return category;
}

/** An account's name as the AI may see it. */
export function accountName(
  { accounts }: AiContext,
  id: string | null | undefined,
): string | null {
  const account = id ? accounts.get(id) : undefined;
  if (!account) return null;
  return account.isHidden ? HIDDEN_NAME : account.name;
}

export type PayeeRow = { name: string | null; transfer_acct: string | null };

/** "Transfer: LEP" for a transfer, otherwise the payee. */
export function payeeName(
  context: AiContext,
  payee: PayeeRow | null | undefined,
): string | null {
  if (!payee) return null;
  return payee.transfer_acct
    ? `Transfer: ${accountName(context, payee.transfer_acct) ?? 'other account'}`
    : payee.name;
}

export async function readPref(id: string): Promise<string | null> {
  const row = await db.first<{ value: string | null }>(
    'SELECT value FROM preferences WHERE id = ?',
    [id],
  );
  return row?.value || null;
}

/** Leaves out empty fields, so replies stay short. */
export function compact<T extends Record<string, unknown>>(item: T) {
  return Object.fromEntries(
    Object.entries(item).filter(
      ([, value]) =>
        value !== null &&
        value !== undefined &&
        value !== '' &&
        value !== false &&
        !(Array.isArray(value) && value.length === 0),
    ),
  );
}
