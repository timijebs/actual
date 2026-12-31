import {
  isTracked,
  keyHint,
  marketNote,
  NO_HOLDINGS,
  parseDecimal,
  priceDigits,
  readHoldings,
  readPrices,
  readPriceSource,
  serializeHoldings,
  serializePriceSource,
  valueHoldings,
  writeDecimal,
} from './guapwise-holdings';
import type { Holding, Holdings, SavedPrices } from './guapwise-holdings';

function holding(changes: Partial<Holding>): Holding {
  return {
    id: 'h',
    name: 'Something',
    symbol: null,
    exchange: '',
    quantity: 1,
    currency: 'EUR',
    price: null,
    ...changes,
  };
}

const prices: SavedPrices = {
  'VWCE.DE': { price: 169.08, currency: 'EUR', time: 1, checked: 1 },
  AAPL: { price: 342.01, currency: 'USD', time: 1, checked: 1 },
};

// 1 EUR = 1.07 USD = 1500 NGN
const rates: Record<string, number> = { EUR: 1, USD: 1.07, NGN: 1500 };
const rateOf = (code: string) => rates[code] ?? null;

describe('what holdings are worth', () => {
  test('adds shares at live prices, typed prices and cash', () => {
    const holdings: Holdings = {
      holdings: [
        holding({ id: 'a', symbol: 'VWCE.DE', quantity: 12.4 }),
        holding({ id: 'b', price: 50, quantity: 2 }),
      ],
      cash: { amount: 31000, currency: 'EUR' },
    };
    expect(valueHoldings(holdings, prices, 'EUR', rateOf)).toEqual({
      values: { a: 209659, b: 10000 },
      cash: 31000,
      total: 250659,
    });
  });

  test('turns dollar prices into naira through the budget currency', () => {
    const holdings: Holdings = {
      holdings: [holding({ id: 'a', symbol: 'AAPL', quantity: 3 })],
      cash: null,
    };
    const { total } = valueHoldings(holdings, prices, 'NGN', rateOf);
    // 1026.03 USD / 1.07 * 1500
    expect(total).toBe(143835981);
  });

  test('needs no rate when price and account share a currency', () => {
    const holdings: Holdings = {
      holdings: [holding({ id: 'a', symbol: 'AAPL', quantity: 1 })],
      cash: null,
    };
    expect(valueHoldings(holdings, prices, 'USD', () => null).total).toBe(
      34201,
    );
  });

  test('has no total while a price or a rate is missing', () => {
    const noPrice: Holdings = {
      holdings: [
        holding({ id: 'a', symbol: 'VWCE.DE' }),
        holding({ id: 'b', symbol: 'NEW.DE' }),
      ],
      cash: null,
    };
    const result = valueHoldings(noPrice, prices, 'EUR', rateOf);
    expect(result.total).toBeNull();
    expect(result.values).toEqual({ a: 16908, b: null });

    const noRate: Holdings = {
      holdings: [holding({ symbol: 'AAPL' })],
      cash: null,
    };
    expect(
      valueHoldings(noRate, prices, 'EUR', code => (code === 'EUR' ? 1 : null))
        .total,
    ).toBeNull();
  });
});

describe('saved settings', () => {
  test('come back as saved, and broken ones count as none', () => {
    const holdings: Holdings = {
      holdings: [holding({ symbol: 'VWCE.DE', quantity: 0.5 })],
      cash: { amount: 0, currency: 'EUR' },
    };
    expect(readHoldings(serializeHoldings(holdings))).toEqual(holdings);
    expect(readHoldings('{oops')).toEqual(NO_HOLDINGS);
    expect(readHoldings('{"holdings":[{"id":"x"}]}')).toEqual(NO_HOLDINGS);
    expect(readPrices('{"A":{"price":0,"currency":"EUR"}}')).toEqual({});
  });

  test('nothing listed and no cash goes back to by hand', () => {
    expect(isTracked(NO_HOLDINGS)).toBe(false);
    expect(serializeHoldings(NO_HOLDINGS)).toBe('');
    expect(
      isTracked({ holdings: [], cash: { amount: 0, currency: 'EUR' } }),
    ).toBe(true);
  });
});

test('the note lists three holdings and counts the rest', () => {
  const list = [
    holding({ symbol: 'VWCE.DE', quantity: 12.4 }),
    holding({ symbol: 'AAPL', quantity: 3 }),
    holding({ name: 'Dangote IPO', price: 0.0123, currency: 'NGN' }),
    holding({}),
    holding({}),
  ];
  expect(marketNote({ holdings: list, cash: null }, prices)).toBe(
    'VWCE.DE 12.4 × 169.08 €, AAPL 3 × $342.01, Dangote IPO 1 × ₦0.01230, +2',
  );
  expect(priceDigits(0.00001234)).toBe(8);
});

describe('typed quantities', () => {
  const english = { thousandsSeparator: ',', decimalSeparator: '.' };
  const french = { thousandsSeparator: '\u202F', decimalSeparator: ',' };
  const german = { thousandsSeparator: '.', decimalSeparator: ',' };

  test.each([
    ['12.4', english, 12.4],
    ['12,4', english, 12.4],
    ['0.0412', german, 0.0412],
    ['0.125', german, 0.125],
    ['1.000', german, 1000],
    ['1,000', english, 1000],
    ['1234,567', english, 1234.567],
    ['1,000', french, 1],
    ['1,234.5', english, 1234.5],
    ['1.234,5', english, 1234.5],
    ['1,000,000', english, 1000000],
    ['1 000,5', french, 1000.5],
    ['.5', english, 0.5],
    ['', english, null],
    ['.', english, null],
    ['abc', english, null],
    ['-3', english, null],
  ])('%s', (typed, format, expected) => {
    expect(parseDecimal(typed, format)).toBe(expected);
  });

  test('editing without changing anything keeps the number', () => {
    for (const format of [english, french, german]) {
      for (const value of [1.234, 12, 100, 0.00000123, 1234.567, 0.125]) {
        expect(parseDecimal(writeDecimal(value, format), format)).toBe(value);
      }
    }
  });
});

describe('price source', () => {
  it('is the keyless default unless a valid key is saved', () => {
    expect(readPriceSource(undefined)).toEqual({ provider: 'yahoo' });
    expect(readPriceSource('not json')).toEqual({ provider: 'yahoo' });
    expect(
      readPriceSource(JSON.stringify({ provider: 'twelvedata', key: ' ' })),
    ).toEqual({ provider: 'yahoo' });
    expect(
      readPriceSource(JSON.stringify({ provider: 'other', key: 'abc' })),
    ).toEqual({ provider: 'yahoo' });
  });

  it('keeps a key and saves nothing for the default', () => {
    const source = { provider: 'twelvedata', key: 'abcd1234' } as const;
    expect(readPriceSource(serializePriceSource(source))).toEqual(source);
    expect(serializePriceSource({ provider: 'yahoo' })).toBe('');
    expect(keyHint('abcd1234')).toBe('…1234');
    expect(keyHint('abc')).toBe('');
  });
});
