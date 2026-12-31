import { describe, expect, it } from 'vitest';

import {
  isRepayChoiceDue,
  loansSavedForIn,
  readLoanSettings,
  repaySources,
  savingsCoverage,
  savingsDueDate,
  simulate,
  withKeptAccount,
} from './loanPlan';

const now = '2026-12';

describe('simulate', () => {
  it('pays an interest-free loan in equal steps', () => {
    const run = simulate({
      owed: 350000,
      annualRate: 0,
      payment: 10000,
      fromMonth: now,
    });
    expect(run.months).toBe(35);
    expect(run.interest).toBe(0);
    expect(run.payoffMonth).toBe('2029-11');
    expect(run.balances[0]).toBe(350000);
    expect(run.balances[run.balances.length - 1]).toBe(0);
  });

  it('adds monthly interest', () => {
    // 1,200.00 at 12% a year, 100.00 a month: 13 months, about 82 interest.
    const run = simulate({
      owed: 120000,
      annualRate: 12,
      payment: 10000,
      fromMonth: now,
    });
    expect(run.months).toBe(13);
    expect(run.interest).toBeGreaterThan(7000);
    expect(run.interest).toBeLessThan(9000);
  });

  it('pays off sooner with an extra payment or a one-off', () => {
    const base = simulate({
      owed: 350000,
      annualRate: 5,
      payment: 10000,
      fromMonth: now,
    });
    const extra = simulate({
      owed: 350000,
      annualRate: 5,
      payment: 10000,
      extra: 5000,
      fromMonth: now,
    });
    const oneOff = simulate({
      owed: 350000,
      annualRate: 5,
      payment: 10000,
      oneTime: 100000,
      oneTimeMonth: '2027-03',
      fromMonth: now,
    });
    expect(extra.months!).toBeLessThan(base.months!);
    expect(extra.interest).toBeLessThan(base.interest);
    expect(oneOff.months!).toBeLessThan(base.months!);
  });

  it('waits for repayments to start, interest-free until then', () => {
    // A prêt d'honneur: 3,500.00, nothing due until October 2027.
    const run = simulate({
      owed: 350000,
      annualRate: 0,
      payment: 10000,
      fromMonth: now,
      startMonth: '2027-10',
    });
    expect(run.balances.slice(0, 10).every(value => value === 350000)).toBe(
      true,
    );
    expect(run.payoffMonth).toBe('2030-08');
  });

  it('lets interest build up before repayments start when asked', () => {
    const quiet = simulate({
      owed: 350000,
      annualRate: 3,
      payment: 10000,
      fromMonth: now,
      startMonth: '2027-10',
    });
    const growing = simulate({
      owed: 350000,
      annualRate: 3,
      payment: 10000,
      fromMonth: now,
      startMonth: '2027-10',
      accruesBeforeStart: true,
    });
    expect(growing.interest).toBeGreaterThan(quiet.interest);
    expect(growing.balances[9]).toBeGreaterThan(350000);
  });

  it('never ends when the payment does not cover the interest', () => {
    expect(
      simulate({
        owed: 1000000,
        annualRate: 24,
        payment: 1000,
        fromMonth: now,
      }).months,
    ).toBeNull();
  });
});

describe('a one-off payment', () => {
  const loan = {
    owed: 350000,
    annualRate: 0,
    payment: 10000,
    fromMonth: now,
  };

  it('counts next month when the loan has been running for a while', () => {
    const run = simulate({ ...loan, startMonth: '2024-01', oneTime: 100000 });
    expect(run.balances[1]).toBe(240000);
    expect(run.months).toBe(25);
  });

  it('counts at once when it is paid this month', () => {
    const paid = (oneTime: number) =>
      simulate({ ...loan, oneTime, oneTimeMonth: now });
    expect(paid(100000).months).toBe(25);
    expect(paid(350000)).toMatchObject({ months: 0, payoffMonth: now });
  });

  it('can clear a loan with no payment, or one too small, on its own', () => {
    expect(
      simulate({
        ...loan,
        payment: 0,
        oneTime: 350000,
        oneTimeMonth: '2027-06',
      }).payoffMonth,
    ).toBe('2027-06');
    // 1% a month on 3,500.00 is 35.00: 30.00 only covers it after the 1,000
    const small = { ...loan, annualRate: 12, payment: 3000 };
    expect(simulate(small).months).toBeNull();
    expect(
      simulate({ ...small, oneTime: 100000, oneTimeMonth: '2027-06' }).months,
    ).not.toBeNull();
  });
});

describe('readLoanSettings', () => {
  it('falls back to zeros for missing or broken values', () => {
    for (const value of [undefined, 'not json']) {
      expect(readLoanSettings(value)).toEqual({
        rate: 0,
        payment: 0,
        extra: 0,
        oneTime: 0,
        oneTimeMonth: null,
        startMonth: null,
        accruesBeforeStart: false,
        savingsCategoryId: null,
        repayChoice: null,
      });
    }
  });

  it('reads saved settings, including older ones', () => {
    expect(
      readLoanSettings('{"rate":3.5,"payment":10000,"extra":2500}'),
    ).toEqual({
      rate: 3.5,
      payment: 10000,
      extra: 2500,
      oneTime: 0,
      oneTimeMonth: null,
      startMonth: null,
      accruesBeforeStart: false,
      savingsCategoryId: null,
      repayChoice: null,
    });
    expect(
      readLoanSettings('{"startMonth":"2027-10","accruesBeforeStart":true}'),
    ).toMatchObject({ startMonth: '2027-10', accruesBeforeStart: true });
    expect(
      readLoanSettings('{"savingsCategoryId":"moat","repayChoice":"savings"}'),
    ).toMatchObject({ savingsCategoryId: 'moat', repayChoice: 'savings' });
  });
});

describe('savings kept for a loan', () => {
  it('says what is covered and what to add each month until the start', () => {
    // 3,500 owed, 550 saved, repayments from October 2027: Dec to Sep
    expect(
      savingsCoverage({
        owed: 350000,
        saved: 55000,
        startMonth: '2027-10',
        currentMonth: now,
      }),
    ).toEqual({
      covered: 55000,
      left: 295000,
      monthsToGo: 10,
      perMonth: 29500,
    });
  });

  it('never covers more than the debt', () => {
    expect(
      savingsCoverage({
        owed: 100000,
        saved: 250000,
        startMonth: '2027-10',
        currentMonth: now,
      }),
    ).toMatchObject({ covered: 100000, left: 0, perMonth: 0 });
  });

  it('has no monthly amount once repayments run', () => {
    expect(
      savingsCoverage({
        owed: 100000,
        saved: 0,
        startMonth: null,
        currentMonth: now,
      }),
    ).toMatchObject({ monthsToGo: null, perMonth: null });
  });

  it('asks how to repay from the month before the start', () => {
    const settings = {
      startMonth: '2027-10',
      repayChoice: null,
      savingsCategoryId: 'moat',
    };
    expect(isRepayChoiceDue(settings, '2027-08')).toBe(false);
    expect(isRepayChoiceDue(settings, '2027-09')).toBe(true);
    expect(isRepayChoiceDue(settings, '2027-10')).toBe(true);
    expect(isRepayChoiceDue(settings, '2027-11')).toBe(false);
    expect(
      isRepayChoiceDue({ ...settings, repayChoice: 'monthly' }, '2027-09'),
    ).toBe(false);
    expect(
      isRepayChoiceDue({ ...settings, savingsCategoryId: null }, '2027-09'),
    ).toBe(false);
  });

  it('wants the savings ready by the end of the month before', () => {
    expect(savingsDueDate('2027-10')).toBe('2027-09-30');
  });
});

describe('repaying with savings', () => {
  const account = (id: string, balance: number, isOffBudget = false) => ({
    id,
    balance,
    isOffBudget,
  });

  it('takes from every account the savings are kept in', () => {
    expect(
      repaySources({
        amount: 55000,
        available: 55000,
        accounts: [account('lep', 30000), account('livret', 40000)],
      }),
    ).toEqual([
      { accountId: 'lep', amount: 30000 },
      { accountId: 'livret', amount: 25000 },
    ]);
  });

  it('never spends more than the category has', () => {
    // 200.00 still in the category, 300.00 already moved to investments
    expect(
      repaySources({
        amount: 50000,
        available: 20000,
        accounts: [account('fund', 30000, true), account('lep', 50000)],
      }),
    ).toEqual([
      { accountId: 'lep', amount: 20000 },
      { accountId: 'fund', amount: 30000 },
    ]);
    expect(
      repaySources({
        amount: 50000,
        available: -100,
        accounts: [account('lep', 50000), account('empty', -5, true)],
      }),
    ).toEqual([]);
  });
});

describe("the account a loan's savings are kept in", () => {
  it('replaces the one shown, and leaves the others alone', () => {
    expect(withKeptAccount(['bank', 'lep'], 'lep', 'livret')).toEqual([
      'bank',
      'livret',
    ]);
    expect(withKeptAccount(['lep', 'bank'], 'lep', 'livret')).toEqual([
      'livret',
      'bank',
    ]);
    expect(withKeptAccount(['bank'], null, 'lep')).toEqual(['bank', 'lep']);
    expect(withKeptAccount(['lep', 'livret'], 'lep', 'livret')).toEqual([
      'livret',
    ]);
    expect(withKeptAccount(['bank', 'lep'], 'lep', null)).toEqual(['bank']);
    expect(withKeptAccount(['bank', 'lep'], 'lep', 'lep')).toEqual([
      'bank',
      'lep',
    ]);
  });
});

test('finds the loans a category is saving for', () => {
  const prefs = {
    'guapwise-loan-pret': '{"savingsCategoryId":"moat"}',
    'guapwise-loan-car': '{"savingsCategoryId":"car"}',
    'guapwise-loan-old': undefined,
    'guapwise-target-moat': '{"savingsCategoryId":"moat"}',
  };
  expect(loansSavedForIn('moat', prefs)).toEqual(['pret']);
  expect(loansSavedForIn('food', prefs)).toEqual([]);
});
