// GuapWise: prices for investment accounts (stocks, ETFs, crypto).
//
// The browser can't ask Yahoo itself (Yahoo sends no CORS header), so this
// server asks for it. Only tickers and search words come in; quantities and
// balances never leave the budget. Yahoo's service is unofficial and meant
// for personal use, so it is only the default for someone's own server: a
// person can instead bring their own Twelve Data key (app-prices-twelvedata).
import { createHash } from 'crypto';

import createDebug from 'debug';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { fetch } from 'undici';

import {
  PriceProviderError,
  twelveQuote,
  twelveSearch,
} from './app-prices-twelvedata';
import {
  requestLoggerMiddleware,
  validateSessionMiddleware,
} from './util/middlewares';

const debug = createDebug('actual:prices');

const YAHOO = 'https://query1.finance.yahoo.com';
const HEADERS = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' };
const TIMEOUT_MS = 8 * 1000;
const CACHE_MS = 10 * 60 * 1000;
const MAX_CACHED = 2000;
const MAX_SYMBOLS = 200;
const MAX_RESULTS = 8;
const PARALLEL = 6;

// A ticker, or a crypto pair written BTC/USD.
const SYMBOL = /^[A-Z0-9][A-Z0-9.^=-]{0,23}(?:\/[A-Z0-9]{1,10})?$/;
const KEY = /^[A-Za-z0-9_-]{8,80}$/;
const CURRENCY = /^[A-Z]{3}$/;
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;

// Some exchanges quote in hundredths of the currency.
const HUNDREDTHS: Record<string, string> = {
  GBp: 'GBP',
  GBX: 'GBP',
  ZAc: 'ZAR',
  ILA: 'ILS',
};

const LISTED_TYPES = new Set(['EQUITY', 'ETF', 'MUTUALFUND', 'CRYPTOCURRENCY']);

export type PriceQuote = {
  symbol: string;
  name: string;
  exchange: string;
  price: number;
  currency: string;
  /** When the exchange last gave this price (epoch ms). */
  time: number;
  /** The price the trading day before closed at, when it is known. */
  previous?: number;
};

type SearchHit = {
  symbol: string;
  name: string;
  exchange: string;
  type: string;
};

/** Where prices come from, as asked for by the budget that wants them. */
type Source = { provider: 'yahoo' } | { provider: 'twelvedata'; key: string };
const YAHOO_SOURCE: Source = { provider: 'yahoo' };

export type PriceProblem = 'bad-key' | 'limit';

/** The source in a request body: absent means Yahoo; null means invalid. */
function readSource(value: unknown): Source | null {
  if (value == null) return YAHOO_SOURCE;
  if (!isRecord(value)) return null;
  if (value.provider === 'yahoo') return YAHOO_SOURCE;
  if (
    value.provider === 'twelvedata' &&
    typeof value.key === 'string' &&
    KEY.test(value.key)
  ) {
    return { provider: 'twelvedata', key: value.key };
  }
  return null;
}

/** Answers are only shared between requests made with the same key. */
function cacheKey(symbol: string, source: Source) {
  if (source.provider === 'yahoo') return `yahoo:${symbol}`;
  const who = createHash('sha256')
    .update(source.key)
    .digest('hex')
    .slice(0, 12);
  return `twelvedata:${who}:${symbol}`;
}

type CacheEntry = { at: number; quote: PriceQuote | null };
const cache = new Map<string, CacheEntry>();

export function clearPriceCache() {
  cache.clear();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function text(value: unknown): string {
  return typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, 120)
    : '';
}

async function askYahoo(path: string) {
  const response = await fetch(`${YAHOO}${path}`, {
    headers: HEADERS,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // An unknown ticker is a 404 with a normal JSON body.
  if (!response.ok && response.status !== 404) {
    throw new Error(`Yahoo answered ${response.status}`);
  }
  return { status: response.status, body: (await response.json()) as unknown };
}

/** Reads the price out of Yahoo's chart answer; null when there is none. */
export function parseChart(body: unknown): PriceQuote | null {
  const chart = isRecord(body) ? body.chart : null;
  const result = isRecord(chart) ? chart.result : null;
  const first: unknown = Array.isArray(result) ? result[0] : null;
  const meta = isRecord(first) ? first.meta : null;
  if (!isRecord(meta)) return null;
  const { symbol, currency, regularMarketPrice, regularMarketTime } = meta;
  if (
    typeof symbol !== 'string' ||
    typeof currency !== 'string' ||
    typeof regularMarketPrice !== 'number' ||
    !Number.isFinite(regularMarketPrice) ||
    regularMarketPrice <= 0
  ) {
    return null;
  }
  const whole = HUNDREDTHS[currency];
  const inWhole = (price: number) =>
    whole ? Number((price / 100).toFixed(6)) : price;
  // Asked for one day, so this is the close of the day before it
  const { chartPreviousClose: previous } = meta;
  return {
    symbol,
    name: text(meta.longName) || text(meta.shortName) || symbol,
    exchange: text(meta.fullExchangeName) || text(meta.exchangeName),
    price: inWhole(regularMarketPrice),
    currency: whole ?? currency,
    time:
      typeof regularMarketTime === 'number'
        ? regularMarketTime * 1000
        : Date.now(),
    ...(typeof previous === 'number' &&
    Number.isFinite(previous) &&
    previous > 0
      ? { previous: inWhole(previous) }
      : {}),
  };
}

function remember(id: string, quote: PriceQuote | null) {
  if (cache.size >= MAX_CACHED) cache.clear();
  cache.set(id, { at: Date.now(), quote });
}

/** A ticker's price: null when the source doesn't know it; throws when it's down. */
async function getQuote(
  symbol: string,
  source: Source,
): Promise<PriceQuote | null> {
  const id = cacheKey(symbol, source);
  const cached = cache.get(id);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.quote;
  let quote: PriceQuote | null;
  if (source.provider === 'twelvedata') {
    quote = await twelveQuote(symbol, source.key);
  } else {
    const { body } = await askYahoo(
      `/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`,
    );
    quote = parseChart(body);
  }
  remember(id, quote);
  return quote;
}

/** Prices for many tickers, a few at a time. */
async function getQuotes(symbols: string[], source: Source) {
  const quotes: Record<string, PriceQuote> = {};
  const missing: string[] = [];
  const failed: string[] = [];
  let problem: PriceProblem | undefined;
  const queue = [...symbols];
  async function work() {
    for (let next = queue.shift(); next; next = queue.shift()) {
      // A wrong key or a used-up limit won't get better within this request.
      if (problem) {
        failed.push(next);
        continue;
      }
      try {
        const quote = await getQuote(next, source);
        if (quote) quotes[next] = quote;
        else missing.push(next);
      } catch (error) {
        debug('No price for a ticker: %O', error);
        if (error instanceof PriceProviderError) problem = error.problem;
        failed.push(next);
      }
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, work));
  return { quotes, missing, failed, ...(problem ? { problem } : {}) };
}

async function searchYahoo(query: string): Promise<SearchHit[]> {
  const { body } = await askYahoo(
    `/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=20&newsCount=0`,
  );
  const list = isRecord(body) && Array.isArray(body.quotes) ? body.quotes : [];
  const hits: SearchHit[] = [];
  for (const item of list as unknown[]) {
    if (!isRecord(item) || typeof item.symbol !== 'string') continue;
    const type = text(item.quoteType);
    if (!LISTED_TYPES.has(type) || !SYMBOL.test(item.symbol)) continue;
    hits.push({
      symbol: item.symbol,
      name: text(item.longname) || text(item.shortname) || item.symbol,
      exchange: text(item.exchDisp),
      type,
    });
  }
  return hits;
}

/**
 * Finds listings by name, ticker or ISIN. Yahoo often knows an ISIN on one
 * exchange only, so an ISIN is searched again by the fund's full name to
 * bring in its other listings (London's VWRA.L leads to Xetra's VWCE.DE).
 */
async function findListings(
  query: string,
  currency: string,
  source: Source,
): Promise<SearchHit[]> {
  if (source.provider === 'twelvedata') {
    const hits = await twelveSearch(query, source.key);
    return hits.map(hit => ({ ...hit, type: '' }));
  }
  let hits = await searchYahoo(query);
  if (ISIN.test(query.toUpperCase()) && hits.length > 0) {
    const [first] = hits;
    const others = await searchYahoo(first.name).catch(() => []);
    hits = [first, ...others.filter(hit => hit.name === first.name)];
  }
  // A full ticker ("VWCE.DE") that search misses can still have a price.
  if (hits.length === 0 && SYMBOL.test(query.toUpperCase())) {
    const symbol = query.toUpperCase();
    hits = [{ symbol, name: '', exchange: '', type: '' }];
  }
  const found = new Map<string, SearchHit>();
  for (const hit of hits) {
    // Crypto comes in dollars first; offer the wanted currency's pair too.
    if (hit.type === 'CRYPTOCURRENCY' && hit.symbol.endsWith('-USD')) {
      const pair = `${hit.symbol.slice(0, -3)}${currency}`;
      if (currency && currency !== 'USD' && !found.has(pair)) {
        found.set(pair, { ...hit, symbol: pair, name: '' });
      }
    }
    if (!found.has(hit.symbol)) found.set(hit.symbol, hit);
  }
  return [...found.values()];
}

/**
 * Puts the wanted currency's listing first within each fund or company
 * (Xetra before the others), without reordering the companies themselves.
 */
export function orderListings<T extends PriceQuote>(
  listings: T[],
  currency: string,
): T[] {
  const names = [...new Set(listings.map(listing => listing.name))];
  const rank = (listing: T) =>
    listing.currency !== currency ? 2 : listing.symbol.endsWith('.DE') ? 0 : 1;
  return names.flatMap(name =>
    listings
      .filter(listing => listing.name === name)
      .sort((a, b) => rank(a) - rank(b)),
  );
}

const app = express();
export { app as handlers };

app.use(requestLoggerMiddleware);
app.use(
  rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    legacyHeaders: false,
    standardHeaders: true,
  }),
);
app.use(express.json());
app.use(validateSessionMiddleware);

app.post('/quotes', async (req, res) => {
  const { symbols, source: asked } = (req.body ?? {}) as {
    symbols?: unknown;
    source?: unknown;
  };
  const source = readSource(asked);
  if (!source) {
    res.status(400).send({ status: 'error', reason: 'invalid-source' });
    return;
  }
  if (
    !Array.isArray(symbols) ||
    symbols.length > MAX_SYMBOLS ||
    !symbols.every(
      (symbol): symbol is string =>
        typeof symbol === 'string' && SYMBOL.test(symbol),
    )
  ) {
    res.status(400).send({ status: 'error', reason: 'invalid-symbols' });
    return;
  }
  res.send({
    status: 'ok',
    data: await getQuotes([...new Set(symbols)], source),
  });
});

app.post('/search', async (req, res) => {
  const body = (req.body ?? {}) as {
    query?: unknown;
    currency?: unknown;
    source?: unknown;
  };
  const source = readSource(body.source);
  if (!source) {
    res.status(400).send({ status: 'error', reason: 'invalid-source' });
    return;
  }
  const query = typeof body.query === 'string' ? body.query.trim() : '';
  const currency =
    typeof body.currency === 'string' && CURRENCY.test(body.currency)
      ? body.currency
      : '';
  if (query === '' || query.length > 80) {
    res.status(400).send({ status: 'error', reason: 'invalid-query' });
    return;
  }
  let listings: SearchHit[];
  try {
    listings = (await findListings(query, currency, source)).slice(
      0,
      MAX_RESULTS + 4,
    );
  } catch (error) {
    debug('Search failed: %O', error);
    res.send({
      status: 'ok',
      data: {
        results: [],
        failed: true,
        ...(error instanceof PriceProviderError
          ? { problem: error.problem }
          : {}),
      },
    });
    return;
  }
  // The search answer has no price (and Yahoo's no currency), so look each up.
  const { quotes, problem } = await getQuotes(
    listings.map(hit => hit.symbol),
    source,
  );
  const results = listings.flatMap(hit => {
    const quote = quotes[hit.symbol];
    return quote ? [{ ...quote, name: hit.name || quote.name }] : [];
  });
  res.send({
    status: 'ok',
    data: {
      results: orderListings(results, currency).slice(0, MAX_RESULTS),
      failed: listings.length > 0 && results.length === 0,
      ...(problem ? { problem } : {}),
    },
  });
});
