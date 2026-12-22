import * as db from '#server/db';
import { post } from '#server/post';
import { setServer } from '#server/server-config';
import { marketChangeId } from '#shared/guapwise-holdings';
import type { Holding } from '#shared/guapwise-holdings';
import * as monthUtils from '#shared/months';

import {
  applyMarketChanges,
  refreshMarket,
  saveHoldings,
} from './guapwise-holdings';

vi.mock('#server/post', async importOriginal => ({
  ...(await importOriginal<object>()),
  post: vi.fn(),
}));

const signIn = vi.hoisted(() => ({ token: 'token' as string | null }));
vi.mock('#platform/server/asyncStorage', () => ({
  getItem: async (key: string) => (key === 'user-token' ? signIn.token : null),
}));

const today = monthUtils.currentDay();
const yesterday = monthUtils.subDays(today, 1);

beforeEach(global.emptyDatabase());
beforeEach(async () => {
  vi.mocked(post).mockReset();
  setServer('https://server.example');
  signIn.token = 'token';
  await db.insert('preferences', { id: 'defaultCurrencyCode', value: 'EUR' });
  await db.insertAccount({ id: 'tr', name: 'Trade Republic', offbudget: 1 });
  await db.insertTransaction({
    account: 'tr',
    amount: 100000,
    date: yesterday,
  });
});

function holding(changes: Partial<Holding>): Holding {
  return {
    id: 'h',
    name: 'Fund',
    symbol: 'VWCE.DE',
    exchange: 'XETRA',
    quantity: 10,
    currency: 'EUR',
    price: null,
    ...changes,
  };
}

function hold(holdings: Holding[], cash: number | null = null) {
  return saveHoldings({
    accountId: 'tr',
    value: JSON.stringify({
      holdings,
      cash: cash == null ? null : { amount: cash, currency: 'EUR' },
    }),
  });
}

function serverSays(prices: Record<string, [number, string]>) {
  vi.mocked(post).mockResolvedValue({
    quotes: Object.fromEntries(
      Object.entries(prices).map(([symbol, [price, currency]]) => [
        symbol,
        { symbol, name: '', exchange: '', price, currency, time: 1000 },
      ]),
    ),
    missing: [],
    failed: [],
  });
}

async function balance() {
  const row = await db.first<{ total: number }>(
    'SELECT SUM(amount) AS total FROM transactions WHERE acct = ? AND tombstone = 0',
    ['tr'],
  );
  return row?.total;
}

async function marketRows() {
  return db.all<{ id: string; amount: number; notes: string }>(
    `SELECT id, amount, notes FROM transactions
     WHERE id LIKE 'gw-market-%' AND tombstone = 0`,
  );
}

describe('GuapWise live prices', () => {
  test('moves the balance to what the holdings are worth, in one row a day', async () => {
    await hold([holding({})], 5000);
    serverSays({ 'VWCE.DE': [150, 'EUR'] });
    expect(await refreshMarket()).toEqual({ status: 'ok' });
    expect(vi.mocked(post).mock.calls[0]).toEqual([
      'https://server.example/prices/quotes',
      { symbols: ['VWCE.DE'] },
      { 'X-ACTUAL-TOKEN': 'token' },
      20000,
    ]);
    expect(await balance()).toBe(155000);
    expect(await marketRows()).toEqual([
      {
        id: marketChangeId('tr', today),
        amount: 55000,
        notes: 'VWCE.DE 10 × 150.00 €',
      },
    ]);

    serverSays({ 'VWCE.DE': [149, 'EUR'] });
    await refreshMarket();
    expect(await balance()).toBe(154000);
    expect(await marketRows()).toHaveLength(1);
  });

  test('takes the row out when nothing moved, and brings it back', async () => {
    await hold([holding({ price: 100, symbol: null })]);
    await applyMarketChanges();
    expect(await marketRows()).toEqual([]);

    await hold([holding({ price: 110, symbol: null })]);
    await applyMarketChanges();
    expect(await balance()).toBe(110000);

    await hold([holding({ price: 100, symbol: null })]);
    await applyMarketChanges();
    expect(await marketRows()).toEqual([]);

    await hold([holding({ price: 90, symbol: null })]);
    await applyMarketChanges();
    expect(await balance()).toBe(90000);
    expect(await marketRows()).toHaveLength(1);
  });

  test("removing the last holding takes the day's change back out", async () => {
    await hold([holding({ price: 200, symbol: null })]);
    await applyMarketChanges();
    expect(await balance()).toBe(200000);
    await saveHoldings({ accountId: 'tr', value: '' });
    await applyMarketChanges();
    expect(await balance()).toBe(100000);
  });

  test('leaves the balance alone when prices cannot be fetched', async () => {
    await hold([holding({})]);
    vi.mocked(post).mockRejectedValue(new Error('network-failure'));
    expect(await refreshMarket()).toEqual({ status: 'failed' });
    expect(await balance()).toBe(100000);

    // Known once, then the server goes away: the last price stays.
    serverSays({ 'VWCE.DE': [150, 'EUR'] });
    await refreshMarket();
    vi.mocked(post).mockRejectedValue(new Error('network-failure'));
    await refreshMarket();
    expect(await balance()).toBe(150000);
  });

  test('asks again only when the prices are old enough', async () => {
    await hold([holding({})]);
    serverSays({ 'VWCE.DE': [150, 'EUR'] });
    await refreshMarket({ minAgeMs: 60000 });
    await refreshMarket({ minAgeMs: 60000 });
    expect(post).toHaveBeenCalledTimes(1);
    await refreshMarket();
    expect(post).toHaveBeenCalledTimes(2);
  });

  test('works with typed prices and no server', async () => {
    signIn.token = null;
    await hold([holding({ price: 120 })]);
    expect(await refreshMarket()).toEqual({ status: 'ok' });
    expect(await balance()).toBe(120000);
    await hold([holding({})]);
    expect(await refreshMarket()).toEqual({ status: 'no-server' });
  });

  test("uses the account's currency and the saved rates", async () => {
    await db.insert('preferences', {
      id: 'guapwise-account-currency-tr',
      value: JSON.stringify({ code: 'NGN', rate: 1600 }),
    });
    await db.insert('preferences', {
      id: 'guapwise-fx-USD',
      value: JSON.stringify({
        base: 'EUR',
        fetched: today,
        rates: { [yesterday]: 1.25 },
      }),
    });
    await hold([holding({ symbol: 'AAPL', quantity: 2 })]);
    serverSays({ AAPL: [100, 'USD'] });
    await refreshMarket();
    // 200 USD = 160 EUR = 256,000 NGN at the account's own rate
    expect(await balance()).toBe(25600000);
  });
});
