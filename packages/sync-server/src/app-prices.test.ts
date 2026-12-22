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
});
