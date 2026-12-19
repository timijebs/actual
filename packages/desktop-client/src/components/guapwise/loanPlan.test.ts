import { describe, expect, it } from 'vitest';

import {
  isRepayChoiceDue,
  readLoanSettings,
  savingsCoverage,
  savingsDueDate,
  simulate,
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
