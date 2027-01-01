// GuapWise: investment accounts that follow live prices.
//
// Prices are fetched through the user's own server, exchange rates come
// from the tables GuapWise already keeps, and each account's balance is
// brought to what its holdings are worth by one Market change transaction
// per day. The rules live in shared/guapwise-holdings.ts.
import * as asyncStorage from '#platform/server/asyncStorage';
import * as connection from '#platform/server/connection';
import { fetch } from '#platform/server/fetch';
import { logger } from '#platform/server/log';
import * as db from '#server/db';
import { isForecastActive } from '#server/forecast/guapwise-forecast';
import { runMutator } from '#server/mutators';
import { post } from '#server/post';
import { getOwnServer } from '#server/server-config';
import { batchMessages } from '#server/sync';
import { batchUpdateTransactions } from '#server/transactions';
import {
  accountCurrency,
  budgetCurrency,
} from '#server/transactions/guapwise-transfer-currency';
import {
  fetchRates,
  FX_RATES_PREF,
  rateOn,
  readFxTable,
  serializeFxTable,
} from '#shared/guapwise-currency';
import type { AccountCurrency } from '#shared/guapwise-currency';
import {
  currenciesToConvert,
  HOLDINGS_PREF,
  isExampleTicker,
  isTracked,
  liveSymbols,
  marketChangeId,
  marketNote,
  nextExamplePrice,
  PRICE_SOURCE_PREF,
  PRICES_PREF,
  readHoldings,
  readPrices,
  readPriceSource,
  serializePriceSource,
  valueHoldings,
} from '#shared/guapwise-holdings';
import type {
  Holdings,
  PriceProblem,
  PriceSource,
  SavedPrice,
  SavedPrices,
} from '#shared/guapwise-holdings';
import * as monthUtils from '#shared/months';

import { createPayee } from './payees';

const TIMEOUT_MS = 20 * 1000;
// Prices that didn't move are only written down once an hour, so an open
// app doesn't fill the sync history with "still the same".
const SAVE_UNCHANGED_MS = 60 * 60 * 1000;
const RATE_RETRY_MS = 15 * 60 * 1000;

/** One listing found by a search, with its current price. */
export type PriceListing = {
  symbol: string;
  name: string;
  exchange: string;
  price: number;
  currency: string;
  time: number;
  /** What the trading day before closed at; older servers don't say. */
  previous?: number;
};

type Quote = Pick<PriceListing, 'price' | 'currency' | 'time' | 'previous'>;

type ServerQuotes = {
  quotes: Record<string, Quote>;
  missing: string[];
  failed: string[];
  /** Why the provider refused, when it did (wrong key, limit used up). */
  problem?: PriceProblem;
};

type HoldingAccount = {
  id: string;
  holdings: Holdings;
  currency: AccountCurrency | null;
};

export type MarketRefresh = {
  /**
   * ok: prices are as fresh as asked for. no-server: not connected to a
   * GuapWise server, so only typed prices work. failed: some or all prices
   * couldn't be fetched. forecast: nothing moves while forecasting.
   */
  status: 'ok' | 'no-server' | 'failed' | 'forecast';
  /** With `failed`: the provider turned the request down. */
  problem?: PriceProblem;
};

async function readPref(id: string): Promise<string | null> {
  const row = await db.first<{ value: string }>(
    'SELECT value FROM preferences WHERE id = ?',
    [id],
  );
  return row?.value ?? null;
}

/** Every open tracking account that has, or had, holdings. */
async function holdingAccounts(): Promise<HoldingAccount[]> {
  const rows = await db.all<{ id: string; value: string | null }>(
    `SELECT a.id, p.value FROM accounts a
     JOIN preferences p ON p.id = ? || a.id
     WHERE a.tombstone = 0 AND a.closed = 0 AND a.offbudget = 1`,
    [HOLDINGS_PREF],
  );
  return Promise.all(
    rows.map(async row => ({
      id: row.id,
      holdings: readHoldings(row.value),
      currency: await accountCurrency(row.id),
    })),
  );
}

/** Where this budget gets its prices from (its own key, or the default). */
async function priceSource(): Promise<PriceSource> {
  return readPriceSource(await readPref(PRICE_SOURCE_PREF));
}

async function askServer<T>(path: string, data: object): Promise<T | null> {
  const token = await asyncStorage.getItem('user-token');
  const server = getOwnServer();
  if (!token || !server) return null;
  const source = await priceSource();
  return (await post(
    `${server.PRICES_SERVER}${path}`,
    // The default needs nothing sent, so an older server still understands.
    source.provider === 'yahoo' ? data : { ...data, source },
    { 'X-ACTUAL-TOKEN': token },
    TIMEOUT_MS,
  )) as T;
}

// When each saved price was last confirmed in this session, for the checks
// that found nothing new and so weren't written down.
const confirmed = new Map<string, number>();

/** Fetches and saves the prices that are older than `minAgeMs`. */
async function refreshPrices(
  accounts: HoldingAccount[],
  minAgeMs: number,
): Promise<MarketRefresh> {
  const symbols = liveSymbols(accounts.map(account => account.holdings));
  if (symbols.length === 0) return { status: 'ok' };
  const now = Date.now();
  const saved = readPrices(await readPref(PRICES_PREF));
  const isDue = (symbol: string) => {
    const price = saved[symbol];
    if (!price) return true;
    const checked = Math.max(price.checked, confirmed.get(symbol) ?? 0);
    return now - checked >= minAgeMs;
  };
  if (!symbols.some(isDue)) return { status: 'ok' };

  const real = symbols.filter(symbol => !isExampleTicker(symbol));
  let answer: ServerQuotes | null = { quotes: {}, missing: [], failed: [] };
  if (real.length > 0) {
    try {
      answer = await askServer<ServerQuotes>('/quotes', { symbols: real });
    } catch (error) {
      logger.log('GuapWise prices could not be fetched', error);
      return { status: 'failed' };
    }
    if (!answer) return { status: 'no-server' };
  }

  const quotes = {
    ...answer.quotes,
    ...exampleQuotes(symbols.filter(isDue), saved, now),
  };
  await runMutator(async () => {
    if (isForecastActive()) return;
    // Read again: another device's prices may have arrived meanwhile.
    const latest = readPrices(await readPref(PRICES_PREF));
    const next: SavedPrices = {};
    let isWorthSaving = false;
    for (const symbol of symbols) {
      const quote = quotes[symbol];
      const old = latest[symbol];
      if (!quote) {
        if (old) next[symbol] = old;
        continue;
      }
      confirmed.set(symbol, now);
      next[symbol] = {
        price: quote.price,
        currency: quote.currency,
        time: quote.time,
        checked: now,
        ...(quote.previous ? { previous: quote.previous } : {}),
      };
      isWorthSaving ||=
        !old ||
        old.price !== quote.price ||
        old.currency !== quote.currency ||
        old.previous !== quote.previous ||
        now - old.checked >= SAVE_UNCHANGED_MS;
    }
    if (isWorthSaving) {
      await db.update('preferences', {
        id: PRICES_PREF,
        value: JSON.stringify(next),
      });
      notify();
    }
  });
  return real.every(symbol => quotes[symbol])
    ? { status: 'ok' }
    : {
        status: 'failed',
        ...(answer.problem ? { problem: answer.problem } : {}),
      };
}

/** The demo's made-up prices, one step further. */
function exampleQuotes(symbols: string[], saved: SavedPrices, now: number) {
  const quotes: Record<string, Quote> = {};
  for (const symbol of symbols.filter(isExampleTicker)) {
    const old: SavedPrice | undefined = saved[symbol];
    if (!old) continue;
    quotes[symbol] = {
      price: nextExamplePrice(old, Math.random()),
      currency: old.currency,
      time: now,
      previous: old.previous ?? old.price,
    };
  }
  return quotes;
}

const rateAttempts = new Map<string, number>();

/**
 * Makes sure today's exchange rate is known for every currency the
 * holdings are priced in. The tables are the ones accounts in other
 * currencies use; a currency only needed here gets a week of rates.
 */
async function refreshRates(accounts: HoldingAccount[], base: string) {
  if (!base) return;
  const today = monthUtils.currentDay();
  const prices = readPrices(await readPref(PRICES_PREF));
  const codes = new Set<string>();
  for (const { holdings, currency } of accounts) {
    for (const code of currenciesToConvert(
      holdings,
      prices,
      currency?.code ?? base,
    )) {
      // An account's own typed rate needs no table.
      if (code !== base && !(currency?.code === code && currency.rate)) {
        codes.add(code);
      }
    }
  }
  for (const code of codes) {
    const pref = `${FX_RATES_PREF}${code}`;
    const table = readFxTable(await readPref(pref), base);
    if (table.fetched === today && rateOn(table, today) != null) continue;
    const key = `${base}:${code}`;
    if (Date.now() - (rateAttempts.get(key) ?? 0) < RATE_RETRY_MS) continue;
    rateAttempts.set(key, Date.now());
    try {
      const fresh = await fetchRates(
        url => fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) }),
        table,
        code,
        monthUtils.subDays(today, 7),
        today,
      );
      if (!fresh) continue;
      await runMutator(async () => {
        if (isForecastActive()) return;
        // The screens may have saved a longer history meanwhile: keep it.
        const latest = readFxTable(await readPref(pref), base);
        await db.update('preferences', {
          id: pref,
          value: serializeFxTable({
            ...fresh,
            rates: { ...latest.rates, ...fresh.rates },
          }),
        });
        notify();
      });
    } catch (error) {
      logger.log('GuapWise exchange rates could not be fetched', error);
    }
  }
}

/**
 * Brings every account with holdings to what they are worth today, by
 * adding, changing or removing today's Market change transaction. Accounts
 * with an unknown price or rate are left as they are.
 */
export async function applyMarketChanges(): Promise<number> {
  const base = await budgetCurrency();
  const prices = readPrices(await readPref(PRICES_PREF));
  const today = monthUtils.currentDay();
  let changed = 0;

  for (const { id: account, holdings, currency } of await holdingAccounts()) {
    const id = marketChangeId(account, today);
    const row = await db.first<{
      amount: number;
      notes: string | null;
      tombstone: number;
    }>('SELECT amount, notes, tombstone FROM transactions WHERE id = ?', [id]);
    const isThere = row != null && !row.tombstone;

    let gap = 0;
    if (isTracked(holdings)) {
      const code = currency?.code ?? base;
      const tables = new Map<string, number | null>([[base, 1]]);
      for (const other of currenciesToConvert(holdings, prices, code)) {
        if (tables.has(other)) continue;
        tables.set(
          other,
          currency?.code === other && currency.rate
            ? currency.rate
            : rateOn(
                readFxTable(await readPref(`${FX_RATES_PREF}${other}`), base),
                today,
              ),
        );
      }
      const { total } = valueHoldings(
        holdings,
        prices,
        code,
        other => tables.get(other) ?? null,
      );
      if (total == null) continue;
      const others = await db.first<{ total: number | null }>(
        `SELECT SUM(amount) AS total FROM transactions
         WHERE acct = ? AND id != ? AND isChild = 0 AND tombstone = 0`,
        [account, id],
      );
      gap = total - (others?.total ?? 0);
    }

    if (gap === 0) {
      if (!isThere) continue;
      await batchUpdateTransactions({
        deleted: [{ id }],
        runTransfers: false,
        detectOrphanPayees: false,
      });
      changed++;
      continue;
    }

    const notes = marketNote(holdings, prices);
    if (!row) {
      await batchUpdateTransactions({
        added: [
          {
            id,
            account,
            date: today,
            amount: gap,
            payee: await createPayee('Market change'),
            notes,
            cleared: true,
          },
        ],
        runTransfers: false,
        detectOrphanPayees: false,
      });
      changed++;
    } else if (!isThere || row.amount !== gap || row.notes !== notes) {
      await batchMessages(() =>
        db.updateTransaction({ id, amount: gap, notes, tombstone: false }),
      );
      changed++;
    }
  }

  if (changed > 0) notify(['transactions', 'payees']);
  return changed;
}

function notify(tables: string[] = []) {
  // Registers and settings listen for outside changes only, so tell them.
  connection.send('sync-event', {
    type: 'success',
    tables: [...tables, 'preferences', 'prefs'],
    syncDisabled: false,
  });
}

/**
 * Refreshes prices older than `minAgeMs` and moves the balances with them.
 * The network part runs outside the change queue, so a slow answer never
 * holds up what the user is typing; the balance changes are not in Undo.
 */
export async function refreshMarket({
  minAgeMs = 0,
}: { minAgeMs?: number } = {}): Promise<MarketRefresh> {
  if (isForecastActive()) return { status: 'forecast' };
  const accounts = await holdingAccounts();
  if (accounts.length === 0) return { status: 'ok' };
  const result = await refreshPrices(accounts, minAgeMs);
  await refreshRates(accounts, await budgetCurrency());
  // Not in a forecast: that is a pretend copy, thrown away afterwards.
  await runMutator(async () => {
    if (!isForecastActive()) await applyMarketChanges();
  });
  return result;
}

/** Saves what an account holds, as one step that Undo reverses. */
export async function saveHoldings({
  accountId,
  value,
}: {
  accountId: string;
  /** The serialized holdings; '' when the last one was removed. */
  value: string;
}): Promise<void> {
  await db.update('preferences', { id: `${HOLDINGS_PREF}${accountId}`, value });
  notify();
}

/** Finds listings by name, ticker or ISIN, with their current price. */
export async function searchPrices({
  query,
  currency,
}: {
  query: string;
  /** The account's currency, whose listings come first. */
  currency: string;
}): Promise<
  | { results: PriceListing[] }
  | { error: 'no-server' | 'failed'; problem?: PriceProblem }
> {
  try {
    const answer = await askServer<{
      results: PriceListing[];
      failed: boolean;
      problem?: PriceProblem;
    }>('/search', { query, currency });
    if (!answer) return { error: 'no-server' };
    return answer.failed
      ? {
          error: 'failed',
          ...(answer.problem ? { problem: answer.problem } : {}),
        }
      : { results: answer.results };
  } catch (error) {
    logger.log('GuapWise price search failed', error);
    return { error: 'failed' };
  }
}

/**
 * Saves where prices come from: the user's own key, or the default. Kept out
 * of Undo (a key is not something to take back by accident), and the answers
 * kept from the old source are dropped so no old price is shown as new.
 */
export async function savePriceSource({
  source,
}: {
  source: PriceSource;
}): Promise<void> {
  await runMutator(async () => {
    await db.update('preferences', {
      id: PRICE_SOURCE_PREF,
      value: serializePriceSource(source),
    });
    await db.update('preferences', { id: PRICES_PREF, value: '' });
    notify();
  });
  confirmed.clear();
}
