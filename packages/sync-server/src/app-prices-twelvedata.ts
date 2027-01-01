// GuapWise: prices from Twelve Data, with the user's own free key.
//
// Twelve Data's free plan is for a person or company's own internal use, so
// a key belongs to the person who got it; GuapWise never ships one. The free
// plan covers US shares and ETFs, forex and crypto (not European exchanges),
// at 8 requests a minute and 800 a day, so the answers are kept for a while
// and a refused request is reported, never retried at once.
import { fetch } from 'undici';

const BASE = 'https://api.twelvedata.com';
const TIMEOUT_MS = 8 * 1000;
const MAX_HITS = 5;

export type TwelveQuote = {
  symbol: string;
  name: string;
  exchange: string;
  price: number;
  currency: string;
  time: number;
  /** The price the trading day before closed at, when it is known. */
  previous?: number;
};

export type TwelveHit = {
  symbol: string;
  name: string;
  exchange: string;
};

/** The provider refused: the key is wrong, or the free limit is used up. */
export class PriceProviderError extends Error {
  constructor(readonly problem: 'bad-key' | 'limit') {
    super(`Price provider refused: ${problem}`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function text(value: unknown): string {
  return typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, 120)
    : '';
}

/** Twelve Data's error answer carries its own code, whatever the HTTP status. */
function errorCode(body: unknown, status: number): number | null {
  if (isRecord(body) && body.status === 'error') {
    return typeof body.code === 'number' ? body.code : status;
  }
  return status >= 400 ? status : null;
}

async function ask(path: string, key: string) {
  const response = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `apikey ${key}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = (await response.json().catch(() => null)) as unknown;
  const code = errorCode(body, response.status);
  if (code === 401) throw new PriceProviderError('bad-key');
  if (code === 429) throw new PriceProviderError('limit');
  return { code, body };
}

/** Reads the price out of a /quote answer; null when there is none. */
export function parseQuote(body: unknown): TwelveQuote | null {
  if (!isRecord(body) || body.status === 'error') return null;
  const { symbol, currency } = body;
  const price = Number(body.close);
  const previous = Number(body.previous_close);
  if (
    typeof symbol !== 'string' ||
    typeof currency !== 'string' ||
    !Number.isFinite(price) ||
    price <= 0
  ) {
    return null;
  }
  return {
    symbol,
    name: text(body.name) || symbol,
    exchange: text(body.exchange),
    price,
    currency,
    time:
      typeof body.timestamp === 'number' ? body.timestamp * 1000 : Date.now(),
    ...(previous > 0 && Number.isFinite(previous) ? { previous } : {}),
  };
}

/**
 * Reads a /symbol_search answer. A listing the plan can't price (marked with
 * a higher plan than Basic) is left out, and so is a second listing of the
 * same ticker: the ticker alone is what a holding keeps.
 */
export function parseSearch(body: unknown): TwelveHit[] {
  const list = isRecord(body) && Array.isArray(body.data) ? body.data : [];
  const hits = new Map<string, TwelveHit>();
  for (const item of list as unknown[]) {
    if (!isRecord(item) || typeof item.symbol !== 'string') continue;
    const type = text(item.instrument_type);
    if (type === 'Index' || type === 'Physical Currency') continue;
    const access = isRecord(item.access) ? item.access : null;
    if (access && typeof access.global === 'string') {
      if (access.global !== 'Basic' && access.plan === 'Basic') continue;
    }
    if (hits.has(item.symbol)) continue;
    hits.set(item.symbol, {
      symbol: item.symbol,
      name: text(item.instrument_name) || item.symbol,
      exchange: text(item.exchange),
    });
  }
  return [...hits.values()].slice(0, MAX_HITS);
}

/** A ticker's price: null when Twelve Data doesn't know it or the plan lacks it. */
export async function twelveQuote(
  symbol: string,
  key: string,
): Promise<TwelveQuote | null> {
  const { code, body } = await ask(
    `/quote?symbol=${encodeURIComponent(symbol)}`,
    key,
  );
  if (code === 400 || code === 403 || code === 404) return null;
  if (code != null) throw new Error(`Twelve Data answered ${code}`);
  return parseQuote(body);
}

export async function twelveSearch(
  query: string,
  key: string,
): Promise<TwelveHit[]> {
  const { code, body } = await ask(
    `/symbol_search?symbol=${encodeURIComponent(query)}&outputsize=30&show_plan=true`,
    key,
  );
  if (code === 400 || code === 404) return [];
  if (code != null) throw new Error(`Twelve Data answered ${code}`);
  return parseSearch(body);
}
