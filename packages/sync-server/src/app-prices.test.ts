import express from 'express';
import request from 'supertest';
import { fetch } from 'undici';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clearPriceCache,
  handlers,
  orderListings,
  parseChart,
} from './app-prices';

vi.mock('undici', async importOriginal => ({
  ...(await importOriginal<object>()),
  fetch: vi.fn(),
}));

const session = vi.hoisted(() => ({ isValid: true }));
vi.mock('./util/middlewares', () => ({
  requestLoggerMiddleware: (_req: unknown, _res: unknown, next: () => void) =>
    next(),
  validateSessionMiddleware: (
    _req: unknown,
    res: { status: (code: number) => { send: (body: object) => void } },
    next: () => void,
  ) => (session.isValid ? next() : res.status(401).send({ status: 'error' })),
}));

const app = express().use('/prices', handlers);

type Meta = Record<string, unknown>;

function chart(meta: Meta) {
  return { chart: { result: [{ meta }], error: null } };
}

/** A pretend Yahoo: tickers with their chart data, searches by words. */
function yahoo(charts: Record<string, Meta>, searches: Record<string, Meta[]>) {
  const answer = (status: number, body: unknown) =>
    ({ ok: status === 200, status, json: async () => body }) as never;
  vi.mocked(fetch).mockImplementation(async input => {
    const url = new URL(String(input));
    expect(url.hostname).toBe('query1.finance.yahoo.com');
    if (url.pathname === '/v1/finance/search') {
      const words = url.searchParams.get('q') ?? '';
      return answer(200, { quotes: searches[words] ?? [] });
    }
    const symbol = decodeURIComponent(url.pathname.split('/').pop() ?? '');
    if (symbol === 'DOWN') return answer(503, null);
    return charts[symbol]
      ? answer(200, chart({ symbol, ...charts[symbol] }))
      : answer(404, { chart: { result: null, error: { code: 'Not Found' } } });
  });
}

beforeEach(() => {
  clearPriceCache();
  session.isValid = true;
  vi.mocked(fetch).mockReset();
});

describe('GuapWise prices', () => {
  it('turns pence into pounds and refuses empty prices', () => {
    const vodafone = chart({
      symbol: 'VOD.L',
      currency: 'GBp',
      regularMarketPrice: 126.3,
      regularMarketTime: 1797945270,
      chartPreviousClose: 125,
      longName: 'Vodafone Group',
      fullExchangeName: 'LSE',
    });
    expect(parseChart(vodafone)).toEqual({
      symbol: 'VOD.L',
      name: 'Vodafone Group',
      exchange: 'LSE',
      price: 1.263,
      currency: 'GBP',
      time: 1797945270000,
      previous: 1.25,
    });
    expect(
      parseChart(
        chart({ symbol: 'X', currency: 'EUR', regularMarketPrice: 0 }),
      ),
    ).toBeNull();
    expect(parseChart({ chart: { result: null } })).toBeNull();
  });

  it('gives prices, says which are unknown, and asks Yahoo once', async () => {
    yahoo({ 'VWCE.DE': { currency: 'EUR', regularMarketPrice: 169.08 } }, {});
    const ask = () =>
      request(app)
        .post('/prices/quotes')
        .send({ symbols: ['VWCE.DE', 'NOPE', 'DOWN'] });
    const { body, status } = await ask();
    expect(status).toBe(200);
    expect(body.data.quotes['VWCE.DE']).toMatchObject({
      price: 169.08,
      currency: 'EUR',
    });
    expect(body.data.missing).toEqual(['NOPE']);
    expect(body.data.failed).toEqual(['DOWN']);
    expect(fetch).toHaveBeenCalledTimes(3);
    await ask();
    // Only the one that failed is asked for again.
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it('only takes tickers from signed-in users', async () => {
    const ask = (symbols: unknown) =>
      request(app).post('/prices/quotes').send({ symbols });
    expect((await ask(['../../secret'])).status).toBe(400);
    expect((await ask('AAPL')).status).toBe(400);
    session.isValid = false;
    expect((await ask(['AAPL'])).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('leads an ISIN to the euro listing on Xetra', async () => {
    const fund = 'Vanguard FTSE All-World UCITS ETF USD Accumulation';
    const hit = (symbol: string, exchDisp: string) => ({
      symbol,
      longname: fund,
      exchDisp,
      quoteType: 'ETF',
    });
    yahoo(
      {
        'VWRA.L': { currency: 'USD', regularMarketPrice: 181 },
        'VWCE.MI': { currency: 'EUR', regularMarketPrice: 169.1 },
        'VWCE.DE': { currency: 'EUR', regularMarketPrice: 169.08 },
      },
      {
        IE00BK5BQT80: [hit('VWRA.L', 'London')],
        [fund]: [
          hit('VWCE.MI', 'Milan'),
          hit('VWCE.DE', 'XETRA'),
          { symbol: 'ES=F', longname: fund, quoteType: 'FUTURE' },
        ],
      },
    );
    const { body } = await request(app)
      .post('/prices/search')
      .send({ query: 'IE00BK5BQT80', currency: 'EUR' });
    expect(
      body.data.results.map((each: { symbol: string }) => each.symbol),
    ).toEqual(['VWCE.DE', 'VWCE.MI', 'VWRA.L']);
  });

  it("offers crypto in the account's currency", async () => {
    yahoo(
      {
        'BTC-EUR': {
          currency: 'EUR',
          regularMarketPrice: 42000,
          longName: 'Bitcoin EUR',
        },
        'BTC-USD': { currency: 'USD', regularMarketPrice: 45000 },
      },
      {
        bitcoin: [
          {
            symbol: 'BTC-USD',
            longname: 'Bitcoin USD',
            quoteType: 'CRYPTOCURRENCY',
          },
        ],
      },
    );
    const { body } = await request(app)
      .post('/prices/search')
      .send({ query: 'bitcoin', currency: 'EUR' });
    expect(body.data.results[0]).toMatchObject({
      symbol: 'BTC-EUR',
      name: 'Bitcoin EUR',
    });
  });

  it('keeps companies in the order they were found', () => {
    const listing = (symbol: string, name: string, currency: string) => ({
      symbol,
      name,
      currency,
      exchange: '',
      price: 1,
      time: 0,
    });
    const found = [
      listing('AAPL', 'Apple Inc.', 'USD'),
      listing('APLE', 'Apple Hospitality', 'USD'),
      listing('APC.DE', 'Apple Inc.', 'EUR'),
    ];
    expect(orderListings(found, 'EUR').map(each => each.symbol)).toEqual([
      'APC.DE',
      'AAPL',
      'APLE',
    ]);
    expect(orderListings(found, 'NGN')[0].symbol).toBe('AAPL');
  });

  describe('with your own Twelve Data key', () => {
    const source = { provider: 'twelvedata', key: 'abcd1234efgh' };

    /** A pretend Twelve Data: quotes by ticker, plus a search answer. */
    function twelve(
      quotes: Record<string, unknown>,
      search: unknown = { data: [], status: 'ok' },
    ) {
      const answer = (status: number, body: unknown) =>
        ({ ok: status < 400, status, json: async () => body }) as never;
      vi.mocked(fetch).mockImplementation(async (input, init) => {
        const url = new URL(String(input));
        expect(url.hostname).toBe('api.twelvedata.com');
        // The key travels in a header, never in the address.
        expect(url.search).not.toContain('abcd1234efgh');
        expect((init?.headers as Record<string, string>).Authorization).toBe(
          'apikey abcd1234efgh',
        );
        if (url.pathname === '/symbol_search') return answer(200, search);
        const symbol = url.searchParams.get('symbol') ?? '';
        const found = quotes[symbol];
        if (found === 'bad-key') {
          return answer(200, {
            code: 401,
            message: 'bad key',
            status: 'error',
          });
        }
        if (found === 'limit') {
          return answer(429, { code: 429, message: 'limit', status: 'error' });
        }
        return found
          ? answer(200, found)
          : answer(200, { code: 404, message: 'none', status: 'error' });
      });
    }

    const apple = {
      symbol: 'AAPL',
      name: 'Apple Inc',
      exchange: 'NASDAQ',
      currency: 'USD',
      timestamp: 1631772000,
      close: '148.85001',
    };

    it('reads a quote and never asks Yahoo', async () => {
      twelve({ AAPL: apple });
      const { body } = await request(app)
        .post('/prices/quotes')
        .send({ symbols: ['AAPL', 'NOPE'], source });
      expect(body.data.quotes.AAPL).toEqual({
        symbol: 'AAPL',
        name: 'Apple Inc',
        exchange: 'NASDAQ',
        price: 148.85001,
        currency: 'USD',
        time: 1631772000000,
      });
      expect(body.data.missing).toEqual(['NOPE']);
      expect(body.data.problem).toBeUndefined();
    });

    it('says when the key is refused', async () => {
      twelve({ AAPL: 'bad-key', MSFT: 'bad-key' });
      const { body } = await request(app)
        .post('/prices/quotes')
        .send({ symbols: ['AAPL', 'MSFT'], source });
      expect(body.data.problem).toBe('bad-key');
      expect(body.data.quotes).toEqual({});
      expect(body.data.failed.sort()).toEqual(['AAPL', 'MSFT']);
    });

    it('says when the free limit is used up', async () => {
      twelve({ AAPL: 'limit' });
      const { body } = await request(app)
        .post('/prices/quotes')
        .send({ symbols: ['AAPL'], source });
      expect(body.data.problem).toBe('limit');
      expect(body.data.failed).toEqual(['AAPL']);
    });

    it('keeps one key from sharing answers with another', async () => {
      twelve({ AAPL: apple });
      await request(app)
        .post('/prices/quotes')
        .send({ symbols: ['AAPL'], source });
      await request(app)
        .post('/prices/quotes')
        .send({ symbols: ['AAPL'], source });
      expect(fetch).toHaveBeenCalledTimes(1);
      vi.mocked(fetch).mockClear();
      const other = { provider: 'twelvedata', key: 'zzzz9999yyyy' };
      vi.mocked(fetch).mockImplementation(
        async () =>
          ({ ok: true, status: 200, json: async () => apple }) as never,
      );
      await request(app)
        .post('/prices/quotes')
        .send({ symbols: ['AAPL'], source: other });
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('searches, leaving out what the free plan cannot price', async () => {
      const hit = (symbol: string, access: string, name = 'Apple Inc') => ({
        symbol,
        instrument_name: name,
        exchange: 'NASDAQ',
        instrument_type: 'Common Stock',
        currency: 'USD',
        access: { global: access, plan: 'Basic' },
      });
      twelve(
        { AAPL: apple, 'BTC/USD': { ...apple, symbol: 'BTC/USD', close: '1' } },
        {
          status: 'ok',
          data: [
            hit('AAPL', 'Basic'),
            hit('AAPL', 'Basic', 'Apple Inc (again)'),
            hit('APC', 'Grow', 'Apple Germany'),
            { ...hit('SPX', 'Basic'), instrument_type: 'Index' },
            hit('BTC/USD', 'Basic', 'Bitcoin'),
          ],
        },
      );
      const { body } = await request(app)
        .post('/prices/search')
        .send({ query: 'apple', currency: 'EUR', source });
      expect(
        body.data.results.map((each: { symbol: string }) => each.symbol),
      ).toEqual(['AAPL', 'BTC/USD']);
      expect(body.data.results[0].name).toBe('Apple Inc');
    });

    it('reports a refused key from a search', async () => {
      twelve({}, { code: 401, message: 'bad key', status: 'error' });
      const { body } = await request(app)
        .post('/prices/search')
        .send({ query: 'apple', currency: 'EUR', source });
      expect(body.data).toMatchObject({
        results: [],
        failed: true,
        problem: 'bad-key',
      });
    });

    it('turns away a source or key it does not understand', async () => {
      const ask = (bad: unknown) =>
        request(app)
          .post('/prices/quotes')
          .send({ symbols: ['AAPL'], source: bad });
      expect((await ask({ provider: 'twelvedata', key: 'a b/c' })).status).toBe(
        400,
      );
      expect((await ask({ provider: 'other' })).status).toBe(400);
      expect(fetch).not.toHaveBeenCalled();
    });
  });
});
