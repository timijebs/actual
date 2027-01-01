import { describe, expect, it } from 'vitest';

import {
  accountRateOn,
  convertAmount,
  emptyFxTable,
  fetchRates,
  fromBase,
  mergeRates,
  needsRefresh,
  parseRates,
  rateOn,
  ratesRequests,
  readAccountCurrency,
  readFxTable,
  serializeAccountCurrency,
  serializeFxTable,
  toBase,
  withRateFrom,
} from './guapwise-currency';
import type { FxTable } from './guapwise-currency';

function table(rates: Record<string, number>, fetched: string | null = null) {
  return { base: 'EUR', fetched, rates } satisfies FxTable;
}

describe('account currency setting', () => {
  it('reads a currency and a typed rate', () => {
    expect(
      readAccountCurrency(
        serializeAccountCurrency({ code: 'NGN', rate: 1500 }),
        'EUR',
      ),
    ).toEqual({ code: 'NGN', rate: 1500 });
  });

  it('treats the budget currency, nothing or rubbish as no setting', () => {
    expect(readAccountCurrency('{"code":"EUR"}', 'EUR')).toBeNull();
    expect(readAccountCurrency('', 'EUR')).toBeNull();
    expect(readAccountCurrency(undefined, 'EUR')).toBeNull();
    expect(readAccountCurrency('not json', 'EUR')).toBeNull();
  });

  it('ignores a typed rate that is not a positive number', () => {
    expect(readAccountCurrency('{"code":"NGN","rate":-3}', 'EUR')).toEqual({
      code: 'NGN',
      rate: null,
    });
  });
});

describe('rate tables', () => {
  it('round-trips and drops rates for another budget currency', () => {
    const saved = serializeFxTable(table({ '2026-12-01': 1500 }, '2026-12-01'));
    expect(readFxTable(saved, 'EUR').rates).toEqual({ '2026-12-01': 1500 });
    expect(readFxTable(saved, 'USD')).toEqual(emptyFxTable('USD'));
  });

  it('uses the last rate on or before a day', () => {
    const rates = table({
      '2026-01-05': 1600,
      '2026-01-12': 1650,
      '2026-12-18': 1491.71,
    });
    expect(rateOn(rates, '2026-01-05')).toBe(1600);
    expect(rateOn(rates, '2026-01-11')).toBe(1600);
    expect(rateOn(rates, '2026-06-01')).toBe(1650);
    expect(rateOn(rates, '2027-01-01')).toBe(1491.71);
  });

  it('uses the first rate for days before the history begins', () => {
    expect(rateOn(table({ '2026-01-05': 1600 }), '2020-01-01')).toBe(1600);
    expect(rateOn(table({}), '2020-01-01')).toBeNull();
  });

  it('lets a typed rate win over fetched rates', () => {
    const rates = table({ '2026-01-05': 1600 });
    expect(
      accountRateOn({ code: 'NGN', rate: 1400 }, rates, '2026-01-05'),
    ).toBe(1400);
    expect(
      accountRateOn({ code: 'NGN', rate: null }, rates, '2026-01-05'),
    ).toBe(1600);
    expect(accountRateOn({ code: 'NGN', rate: null }, null, '2026-01-05')).toBe(
      null,
    );
  });
});

describe('a typed rate that changes', () => {
  const bank = { code: 'NGN', rate: 1400 };

  it('counts from its day on, older payments keep theirs', () => {
    const changed = withRateFrom(bank, 1500, '2026-06-01', 'EUR');
    expect(accountRateOn(changed, null, '2026-05-31')).toBe(1400);
    expect(accountRateOn(changed, null, '2026-06-01')).toBe(1500);
    const daily = withRateFrom(changed, null, '2026-07-01', 'EUR');
    const rates = table({ '2026-01-05': 1600 });
    expect(accountRateOn(daily, rates, '2026-05-31')).toBe(1400);
    expect(accountRateOn(daily, rates, '2026-06-30')).toBe(1500);
    expect(accountRateOn(daily, rates, '2026-07-01')).toBe(1600);
    expect(readAccountCurrency(serializeAccountCurrency(daily), 'EUR')).toEqual(
      daily,
    );
  });

  it('can be corrected the same day', () => {
    const typo = withRateFrom(bank, 15000, '2026-06-01', 'EUR');
    const fixed = withRateFrom(typo, 1500, '2026-06-01', 'EUR');
    expect(fixed.earlier).toEqual([{ until: '2026-06-01', rate: 1400 }]);
    expect(withRateFrom(typo, 1400, '2026-06-01', 'EUR').earlier).toBe(
      undefined,
    );
  });

  it('means nothing once the budget has another currency', () => {
    const typed = withRateFrom(bank, 1500, '2026-06-01', 'EUR');
    expect(readAccountCurrency(serializeAccountCurrency(typed), 'USD')).toEqual(
      { code: 'NGN', rate: null },
    );
  });
});

it('never changes a rate a day already has', () => {
  expect(
    mergeRates(table({ '2026-01-05': 1600 }), { '2026-01-05': 1601 }, 'x')
      .rates,
  ).toEqual({ '2026-01-05': 1600 });
});

describe('converting amounts', () => {
  it('turns naira into euros and back, in cents', () => {
    // 1,491,710.00 NGN at 1,491.71 NGN per euro is 1,000.00 EUR
    expect(toBase(149171000, 1491.71)).toBe(100000);
    expect(fromBase(100000, 1491.71)).toBe(149171000);
  });

  it('converts between two other currencies through the budget currency', () => {
    // 1,000 USD at 1.16 USD per euro is 862.07 EUR, then naira
    expect(convertAmount(100000, 1.16, 1491.71)).toBe(
      Math.round((100000 / 1.16) * 1491.71),
    );
    expect(convertAmount(12345, 1, 1)).toBe(12345);
  });
});

describe('fetching rates', () => {
  it('asks weekly for old history and daily for the last three months', () => {
    const urls = ratesRequests(table({}), 'NGN', '2025-01-10', '2026-12-19');
    expect(urls).toEqual([
      'https://api.frankfurter.dev/v2/rates?from=2025-01-03&to=2026-09-20&base=EUR&quotes=NGN&group=week',
      'https://api.frankfurter.dev/v2/rates?from=2026-09-20&to=2026-12-19&base=EUR&quotes=NGN',
    ]);
  });

  it('only asks for the days since the last fetch when history is there', () => {
    const urls = ratesRequests(
      table({ '2025-01-06': 1600 }, '2026-12-18'),
      'NGN',
      '2025-01-10',
      '2026-12-19',
    );
    expect(urls).toEqual([
      'https://api.frankfurter.dev/v2/rates?from=2026-12-11&to=2026-12-19&base=EUR&quotes=NGN',
    ]);
  });

  it('keeps only rates for the asked pair', () => {
    expect(
      parseRates(
        [
          { date: '2026-12-18', base: 'EUR', quote: 'EUR', rate: 1 },
          { date: '2026-12-18', base: 'EUR', quote: 'NGN', rate: 1491.71 },
          { date: 'bad', base: 'EUR', quote: 'NGN', rate: 2 },
        ],
        'EUR',
        'NGN',
      ),
    ).toEqual({ '2026-12-18': 1491.71 });
  });

  it('merges fetched rates and remembers the day', async () => {
    const answers: Record<string, unknown> = {};
    const fetchFn = async (url: string) => {
      answers[url] = true;
      return {
        ok: true,
        json: async () => [
          { date: '2026-12-18', base: 'EUR', quote: 'NGN', rate: 1491.71 },
        ],
      };
    };
    const result = await fetchRates(
      fetchFn,
      table({ '2026-11-02': 1500 }, '2026-12-10'),
      'NGN',
      '2026-11-05',
      '2026-12-19',
    );
    expect(result).toEqual(
      table({ '2026-11-02': 1500, '2026-12-18': 1491.71 }, '2026-12-19'),
    );
  });

  it('gives nothing back when Frankfurter cannot be reached', async () => {
    const result = await fetchRates(
      async () => ({ ok: false, json: async () => null }),
      table({}),
      'NGN',
      '2026-11-05',
      '2026-12-19',
    );
    expect(result).toBeNull();
  });

  it('fetches again once a day, or when older history is needed', () => {
    const rates = table({ '2026-01-05': 1600 }, '2026-12-19');
    expect(needsRefresh(rates, '2026-02-01', '2026-12-19')).toBe(false);
    expect(needsRefresh(rates, '2026-02-01', '2026-12-20')).toBe(true);
    expect(needsRefresh(rates, '2025-02-01', '2026-12-19')).toBe(true);
  });
});
