import { describe, expect, it } from 'vitest';

import { toBase } from './guapwise-currency';
import {
  countedUntil,
  exchangeByMonth,
  mondayOnOrBefore,
} from './guapwise-exchange';
import type { ExchangeEntry } from './guapwise-exchange';

// Ada budgets in naira and has a euro account. Rates are euros per naira,
// the way the app keeps them; the comments say what a euro costs.
const RATES: Record<string, number> = {
  '2027-01-04': 1 / 1500,
  '2027-02-01': 1 / 1550,
  '2027-02-08': 1 / 1450,
};

function rate(day: string) {
  const known = Object.keys(RATES)
    .filter(known => known <= day)
    .sort();
  return RATES[known.at(-1) ?? '2027-01-04'];
}

const worthOn = (_account: string, amount: number, day: string) =>
  toBase(amount, rate(day));

function paid(date: string, euros: number): ExchangeEntry {
  return {
    account: 'euros',
    date,
    amount: euros * 100,
    value: worthOn('euros', euros * 100, date),
  };
}

const months = ['2026-12', '2027-01', '2027-02', '2027-03'];

function exchange(
  entries: ExchangeEntry[],
  today: string,
  counted: Record<string, string> = {},
) {
  const result = exchangeByMonth({
    entries,
    months,
    today,
    countedByHand: month => counted[month],
    worthOn,
  });
  // Whole naira
  return months.map(month => (result.get(month) ?? 0) / 100);
}

describe('the day rates are counted', () => {
  it('is the Monday on or before today', () => {
    expect(mondayOnOrBefore('2027-02-01')).toBe('2027-02-01');
    expect(mondayOnOrBefore('2027-02-07')).toBe('2027-02-01');
    expect(mondayOnOrBefore('2027-01-31')).toBe('2027-01-25');
  });

  it('is the last Monday of a month that is over', () => {
    expect(countedUntil('2027-01', '2027-02-10')).toBe('2027-01-25');
    expect(countedUntil('2027-02', '2027-02-10')).toBe('2027-02-08');
  });

  it('is a later day when counted by hand, until the next Monday', () => {
    expect(countedUntil('2027-02', '2027-02-04', '2027-02-03')).toBe(
      '2027-02-03',
    );
    expect(countedUntil('2027-02', '2027-02-08', '2027-02-03')).toBe(
      '2027-02-08',
    );
  });
});

describe('what exchange rates add to Unassigned', () => {
  const ada = [paid('2027-01-05', 200), paid('2027-01-10', -20)];

  it('adds what the money left is worth more, on a Monday', () => {
    // 180 euros: 270,000 naira at 1,500, then 279,000 at 1,550
    expect(exchange(ada, '2027-01-31')).toEqual([0, 0, 0, 0]);
    expect(exchange(ada, '2027-02-01')).toEqual([0, 0, 9000, 0]);
    expect(exchange(ada, '2027-02-07')).toEqual([0, 0, 9000, 0]);
  });

  it('adds up the Mondays of the month', () => {
    // 1,450 a week later: 261,000, so 9,000 less than it was counted for
    expect(exchange(ada, '2027-02-08')).toEqual([0, 0, -9000, 0]);
  });

  it('waits for Monday unless it is counted by hand', () => {
    RATES['2027-01-29'] = 1 / 1600;
    try {
      expect(exchange(ada, '2027-01-30')).toEqual([0, 0, 0, 0]);
      const byHand = { '2027-01': '2027-01-30' };
      expect(exchange(ada, '2027-01-30', byHand)).toEqual([0, 18000, 0, 0]);
      // February takes it from there: 279,000 after 288,000
      expect(exchange(ada, '2027-02-01', byHand)).toEqual([0, 18000, -9000, 0]);
    } finally {
      delete RATES['2027-01-29'];
    }
  });

  it('leaves nothing behind once the money is spent', () => {
    // The last 180 euros leave at 1,550 each: 279,000 for 270,000 counted
    const spent = [...ada, paid('2027-02-02', -180)];
    expect(exchange(spent, '2027-02-08')).toEqual([0, 0, 9000, 0]);
  });

  it('counts what changing money cost at once', () => {
    // 100 euros leave, worth 150,000; 145,000 naira arrive
    const entries: ExchangeEntry[] = [
      paid('2027-01-05', 200),
      {
        ...paid('2027-01-12', -100),
        other: { date: '2027-01-13', value: 14500000, counted: false },
      },
    ];
    expect(exchange(entries, '2027-01-14')).toEqual([0, -5000, 0, 0]);
  });
});
