import type { Outlook } from '@actual-app/core/server/forecast/guapwise-outlook';
import { describe, expect, it } from 'vitest';

import { summarizeOutlook } from './outlookData';

const account = (
  id: string,
  name: string,
  firstBelowZero: string | null,
  lowest: number,
) => ({
  id,
  name,
  balance: 0,
  lowest: { date: '2026-12-10', balance: lowest },
  firstBelowZero,
});

function outlook(): Outlook {
  return {
    startDate: '2026-12-09',
    endDate: '2027-06-09',
    accounts: [
      account('a', 'Revolut', '2026-12-24', -12060),
      account('b', 'LCL', null, 50000),
      account('e', 'Expected money', null, 0),
    ],
    rows: [
      { date: '2026-12-09', balances: { a: 10000, b: 50000, e: 0 }, moves: [] },
      {
        date: '2026-12-24',
        balances: { a: -12060, b: 50000, e: 0 },
        moves: [],
      },
      {
        date: '2027-05-24',
        balances: { a: -50000, b: 20000, e: 200000 },
        moves: [],
      },
    ],
  };
}

describe('summarizeOutlook', () => {
  it('names the first account that runs short', () => {
    const summary = summarizeOutlook(outlook());
    expect(summary).toMatchObject({
      kind: 'summary',
      dip: { account: { name: 'Revolut' }, date: '2026-12-24', isNow: false },
    });
  });

  it('says where the accounts are lowest when none runs short', () => {
    const o = outlook();
    o.accounts = [
      account('a', 'Revolut', null, 8000),
      account('b', 'LCL', null, 50000),
    ];
    expect(summarizeOutlook(o)).toMatchObject({
      dip: null,
      lowest: { account: { name: 'Revolut' }, balance: 8000 },
      together: null,
    });
  });

  it('counts the expected money together, only inside a forecast', () => {
    const summary = summarizeOutlook(outlook());
    // 60,000 today, 37,940 on the 24th, 170,000 with the expected money
    expect(summary).toMatchObject({
      together: {
        belowOn: null,
        isNow: false,
        lowest: { balance: 37940, date: '2026-12-24' },
      },
    });
    const without = outlook();
    without.rows[2].balances.e = 0; // -50,000 + 20,000 = -30,000
    expect(summarizeOutlook(without)).toMatchObject({
      together: { belowOn: '2027-05-24' },
    });
  });

  it('follows the chosen accounts', () => {
    const summary = summarizeOutlook(outlook(), ['a']);
    expect(summary).toMatchObject({
      dip: { account: { name: 'Revolut' } },
      together: null,
    });
  });

  it('says nothing without accounts', () => {
    expect(summarizeOutlook(outlook(), [])).toEqual({ kind: 'none' });
  });
});
