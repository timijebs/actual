/**
 * GuapWise: what an investment account holds, and what it is worth.
 *
 * A tracking account (Trade Republic, Bamboo, a crypto wallet) can list its
 * holdings: a ticker and how many, or something with a price typed by hand,
 * plus the cash waiting in the account. The account's balance then follows
 * the holdings: one "Market change" transaction per account and day carries
 * the difference, edited in place while the day goes on.
 *
 * Prices come from the user's own GuapWise server (see sync-server's
 * app-prices.ts). A total is only worked out when every price and exchange
 * rate it needs is known: a missing price never moves a balance.
 */

import { getCurrency } from './currencies';
import { convertAmount } from './guapwise-currency';

/** Synced pref per account: its holdings (JSON, '' = kept by hand). */
export const HOLDINGS_PREF = 'guapwise-holdings-';
/** Synced pref: the last prices of everything held (JSON). */
export const PRICES_PREF = 'guapwise-prices';
/** Synced pref per account: 'true' hides its Market change rows. */
export const HIDE_MARKET_PREF = 'guapwise-hide-market-';
/** Synced pref: where prices come from (JSON, '' = the server's default). */
export const PRICE_SOURCE_PREF = 'guapwise-price-source';

/** Where live prices come from. */
export type PriceSource =
  /** The keyless default: fine for your own server, not for a public app. */
  | { provider: 'yahoo' }
  /** Twelve Data with the user's own free key (US shares, ETFs and crypto). */
  | { provider: 'twelvedata'; key: string };

export const DEFAULT_PRICE_SOURCE: PriceSource = { provider: 'yahoo' };

/** Why a price provider turned a request down. */
export type PriceProblem = 'bad-key' | 'limit';

export type Holding = {
  id: string;
  name: string;
  /** The ticker a live price is fetched for; null = priced by hand only. */
  symbol: string | null;
  exchange: string;
  quantity: number;
  /** The price's currency. */
  currency: string;
  /** A price typed by hand; it replaces the live one. */
  price: number | null;
};

export type Holdings = {
  holdings: Holding[];
  /** Cash waiting in the account, in cents; null = none typed. */
  cash: { amount: number; currency: string } | null;
};

export type SavedPrice = {
  price: number;
  currency: string;
  /** When the exchange last gave this price (epoch ms). */
  time: number;
  /** When GuapWise last got an answer for it (epoch ms). */
  checked: number;
  /** What the trading day before closed at; absent when it isn't known. */
  previous?: number;
};

export type SavedPrices = Record<string, SavedPrice>;

export const NO_HOLDINGS: Holdings = { holdings: [], cash: null };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function parse(value: string | null | undefined): unknown {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/** An account's saved holdings; empty when there are none. */
export function readHoldings(value: string | null | undefined): Holdings {
  const saved = parse(value);
  if (!isRecord(saved)) return NO_HOLDINGS;
  const holdings: Holding[] = [];
  for (const item of Array.isArray(saved.holdings)
    ? (saved.holdings as unknown[])
    : []) {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      !isNumber(item.quantity) ||
      item.quantity <= 0
    ) {
      continue;
    }
    holdings.push({
      id: item.id,
      name: typeof item.name === 'string' ? item.name : '',
      symbol: typeof item.symbol === 'string' ? item.symbol : null,
      exchange: typeof item.exchange === 'string' ? item.exchange : '',
      quantity: item.quantity,
      currency: typeof item.currency === 'string' ? item.currency : '',
      price: isNumber(item.price) && item.price >= 0 ? item.price : null,
    });
  }
  const { cash } = saved;
  return {
    holdings,
    cash:
      isRecord(cash) &&
      isNumber(cash.amount) &&
      typeof cash.currency === 'string'
        ? { amount: Math.round(cash.amount), currency: cash.currency }
        : null,
  };
}

export function serializeHoldings(holdings: Holdings): string {
  return isTracked(holdings) ? JSON.stringify(holdings) : '';
}

/**
 * Whether the balance follows the holdings. With nothing listed and no cash
 * typed, the account goes back to being kept by hand.
 */
export function isTracked({ holdings, cash }: Holdings): boolean {
  return holdings.length > 0 || cash != null;
}

export function readPrices(value: string | null | undefined): SavedPrices {
  const saved = parse(value);
  const prices: SavedPrices = {};
  if (!isRecord(saved)) return prices;
  for (const [symbol, item] of Object.entries(saved)) {
    if (
      isRecord(item) &&
      isNumber(item.price) &&
      item.price > 0 &&
      typeof item.currency === 'string' &&
      isNumber(item.time) &&
      isNumber(item.checked)
    ) {
      prices[symbol] = {
        price: item.price,
        currency: item.currency,
        time: item.time,
        checked: item.checked,
        ...(isNumber(item.previous) && item.previous > 0
          ? { previous: item.previous }
          : {}),
      };
    }
  }
  return prices;
}

/** The saved price source; the default when nothing valid is saved. */
export function readPriceSource(value: string | null | undefined): PriceSource {
  const saved = parse(value);
  if (
    isRecord(saved) &&
    saved.provider === 'twelvedata' &&
    typeof saved.key === 'string' &&
    saved.key.trim() !== ''
  ) {
    return { provider: 'twelvedata', key: saved.key.trim() };
  }
  return DEFAULT_PRICE_SOURCE;
}

/** What is saved: nothing for the default, so it stays out of the budget. */
export function serializePriceSource(source: PriceSource): string {
  return source.provider === 'yahoo' ? '' : JSON.stringify(source);
}

/** The last four characters of a key, so it can be recognised, not read. */
export function keyHint(key: string): string {
  return key.length <= 4 ? '' : `…${key.slice(-4)}`;
}

/** Tickers that need a live price (a typed price replaces it). */
export function liveSymbols(accounts: Holdings[]): string[] {
  const symbols = new Set<string>();
  for (const { holdings } of accounts) {
    for (const { symbol, price } of holdings) {
      if (symbol && price == null) symbols.add(symbol);
    }
  }
  return [...symbols].sort();
}

/** A holding's price and its currency; null when it isn't known yet. */
export function priceOf(
  holding: Holding,
  prices: SavedPrices,
): { price: number; currency: string } | null {
  if (holding.price != null) {
    return { price: holding.price, currency: holding.currency };
  }
  return holding.symbol ? (prices[holding.symbol] ?? null) : null;
}

/** Units of a currency per unit of the budget's; null when unknown. */
export type RateOf = (code: string) => number | null;

/** Cents of one currency in another; null while a rate is missing. */
export function convertCents(
  cents: number,
  from: string,
  to: string,
  rateOf: RateOf,
): number | null {
  if (from === to) return Math.round(cents);
  const fromRate = rateOf(from);
  const toRate = rateOf(to);
  if (fromRate == null || toRate == null) return null;
  return Math.round(convertAmount(cents, fromRate, toRate));
}

export type Valuation = {
  /** Worth of each holding in the account's currency, by holding id. */
  values: Record<string, number | null>;
  cash: number | null;
  /** Null while any price or rate is unknown. */
  total: number | null;
};

/** What the holdings are worth, in cents of the account's currency. */
export function valueHoldings(
  { holdings, cash }: Holdings,
  prices: SavedPrices,
  currency: string,
  rateOf: RateOf,
): Valuation {
  const values: Valuation['values'] = {};
  let total: number | null = 0;
  const add = (value: number | null) => {
    total = total == null || value == null ? null : total + value;
  };
  for (const holding of holdings) {
    const price = priceOf(holding, prices);
    const value = price
      ? convertCents(
          price.price * holding.quantity * 100,
          price.currency,
          currency,
          rateOf,
        )
      : null;
    values[holding.id] = value;
    add(value);
  }
  const cashValue = cash
    ? convertCents(cash.amount, cash.currency, currency, rateOf)
    : null;
  if (cash) add(cashValue);
  return { values, cash: cashValue, total };
}

/** How much a live price rose or fell on its last trading day, in percent. */
export function dayPercent(
  holding: Holding,
  prices: SavedPrices,
): number | null {
  const live = holding.price == null && holding.symbol;
  const saved = live ? prices[live] : undefined;
  return saved?.previous == null
    ? null
    : (saved.price / saved.previous - 1) * 100;
}

/**
 * What the last trading day did to an account: its live holdings at today's
 * price against the close before, in cents of the account's currency. Typed
 * prices and cash stand still. Null when no live price has a close to compare
 * with, or the total isn't known.
 */
export function dayChange(
  holdings: Holdings,
  prices: SavedPrices,
  { values, total }: Valuation,
): { change: number; percent: number } | null {
  if (total == null) return null;
  let change: number | null = null;
  for (const holding of holdings.holdings) {
    const percent = dayPercent(holding, prices);
    const value = values[holding.id];
    if (percent == null || value == null) continue;
    change = (change ?? 0) + value - value / (1 + percent / 100);
  }
  if (change == null) return null;
  const before = total - change;
  return {
    change: Math.round(change),
    percent: before > 0 ? (change / before) * 100 : 0,
  };
}

/** Currencies that need an exchange rate to work out the total. */
export function currenciesToConvert(
  { holdings, cash }: Holdings,
  prices: SavedPrices,
  currency: string,
): string[] {
  const codes = new Set<string>();
  for (const holding of holdings) {
    const price = priceOf(holding, prices);
    if (price) codes.add(price.currency);
  }
  if (cash) codes.add(cash.currency);
  codes.delete(currency);
  // Converting goes through the budget's currency, so both sides need one.
  if (codes.size > 0) codes.add(currency);
  return [...codes];
}

const EXAMPLE = 'EXAMPLE:';

/**
 * Tickers that don't exist, for the demo budget. No server is asked for
 * them: their made-up prices move a little each time they are refreshed.
 */
export function exampleTicker(name: string): string {
  return EXAMPLE + name;
}

export function isExampleTicker(symbol: string): boolean {
  return symbol.startsWith(EXAMPLE);
}

/** The ticker as it is shown; null for what only has a typed price. */
export function tickerOf({ symbol }: Holding): string | null {
  return symbol && isExampleTicker(symbol)
    ? symbol.slice(EXAMPLE.length)
    : symbol;
}

/**
 * A made-up price's next step: up or down by less than one percent, and
 * never further than three from the close before.
 */
export function nextExamplePrice(
  { price, previous = price }: SavedPrice,
  random: number,
): number {
  const moved = price * (1 + (random * 1.7 - 0.8) / 100);
  const near = Math.min(previous * 1.03, Math.max(previous * 0.97, moved));
  return Number(near.toFixed(priceDigits(near)));
}

const MARKET_ID = 'gw-market-';

/**
 * The id of an account's Market change transaction for a day. It is fixed,
 * so two open devices edit the same row instead of adding one each.
 */
export function marketChangeId(accountId: string, day: string): string {
  return `${MARKET_ID}${accountId}-${day}`;
}

export function isMarketChange(transactionId: string): boolean {
  return transactionId.startsWith(MARKET_ID);
}

/** Matches every Market change id in a query ($like). */
export const MARKET_CHANGE_LIKE = `${MARKET_ID}%`;

/** A price the way it's written: at least cents, more for tiny prices. */
export function priceDigits(price: number): number {
  if (price >= 1 || price === 0) return 2;
  return Math.min(8, 3 - Math.floor(Math.log10(price)));
}

const NOTE_HOLDINGS = 3;

/**
 * What a day's Market change was worked out from, e.g.
 * "VWCE.DE 12.4 × €169.08, AAPL 3 × $342.01, +2". Written the same on every
 * device, whatever its language, so the note doesn't flip back and forth.
 */
export function marketNote(
  { holdings }: Holdings,
  prices: SavedPrices,
): string {
  const parts = holdings.slice(0, NOTE_HOLDINGS).map(holding => {
    const label = tickerOf(holding) ?? holding.name;
    const price = priceOf(holding, prices);
    if (!price) return label;
    const { symbol, symbolFirst } = getCurrency(price.currency);
    const digits = price.price.toFixed(priceDigits(price.price));
    const written = !symbol
      ? `${digits} ${price.currency}`
      : symbolFirst
        ? `${symbol}${digits}`
        : `${digits} ${symbol}`;
    return `${label} ${holding.quantity} × ${written}`;
  });
  const more = holdings.length - NOTE_HOLDINGS;
  return more > 0 ? `${parts.join(', ')}, +${more}` : parts.join(', ');
}

/** A price older than this wasn't refreshed for a while: say so. */
export const STALE_MS = 24 * 60 * 60 * 1000;

/** When the live prices were last checked; null with no live price. */
export function lastChecked(
  holdings: Holdings,
  prices: SavedPrices,
): number | null {
  const times = liveSymbols([holdings]).flatMap(symbol =>
    prices[symbol] ? [prices[symbol].checked] : [],
  );
  return times.length > 0 ? Math.min(...times) : null;
}

/** The user's separators, as getNumberFormat gives them. */
type Separators = { thousandsSeparator: string; decimalSeparator: string };

/**
 * Reads a typed quantity or price with any number of decimals. A dot or a
 * comma both work as the decimal sign, whatever the number format; only
 * "1,000" with the format's own thousands sign is read as a thousand (never
 * "1234,567", which nobody groups that way).
 */
export function parseDecimal(
  typed: string,
  { thousandsSeparator }: Separators,
): number | null {
  const value = typed.replace(/[\s\u00A0\u202F'’]/g, '');
  if (!/^\d*(?:[.,]\d*)*$/.test(value) || !/\d/.test(value)) return null;
  const signs = value.replace(/\d/g, '');
  const last = Math.max(value.lastIndexOf('.'), value.lastIndexOf(','));
  const whole = value.slice(0, Math.max(0, last)).replace(/[.,]/g, '');
  const rest = value.slice(last + 1);
  const isThousands =
    last !== -1 &&
    rest.length === 3 &&
    Number(whole) > 0 &&
    // "1,000,000" (the same sign twice) or "1,000" in a 1,000.00 format.
    (signs.length > 1
      ? new Set(signs).size === 1
      : value[last] === thousandsSeparator && whole.length <= 3);
  const number =
    last === -1
      ? Number(value)
      : Number(isThousands ? whole + rest : `${whole || '0'}.${rest || '0'}`);
  return Number.isFinite(number) ? number : null;
}

/** A quantity or price ready to edit; parseDecimal reads it back the same. */
export function writeDecimal(
  value: number,
  { decimalSeparator }: Separators,
): string {
  const text = value.toFixed(10).replace(/\.?0+$/, '');
  return text.replace('.', decimalSeparator);
}
