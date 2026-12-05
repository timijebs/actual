import { describe, expect, it } from 'vitest';

import { payoff, readLoanSettings } from './loanPlan';

describe('payoff', () => {
  it('pays an interest-free loan in equal steps', () => {
    expect(payoff(350000, 0, 10000)).toEqual({ months: 35, interest: 0 });
  });

  it('adds monthly interest', () => {
    // 1,200.00 at 12% a year, 100.00 a month: 13 months, about 82 interest.
    const result = payoff(120000, 12, 10000);
    expect(result.months).toBe(13);
    expect(result.interest).toBeGreaterThan(7000);
    expect(result.interest).toBeLessThan(9000);
  });

  it('pays off sooner with an extra payment', () => {
    const base = payoff(350000, 5, 10000);
    const faster = payoff(350000, 5, 15000);
    expect(faster.months!).toBeLessThan(base.months!);
    expect(faster.interest).toBeLessThan(base.interest);
  });

  it('never ends when the payment does not cover the interest', () => {
    expect(payoff(1000000, 24, 1000).months).toBeNull();
  });
});

describe('readLoanSettings', () => {
  it('falls back to zeros for missing or broken values', () => {
    expect(readLoanSettings(undefined)).toEqual({
      rate: 0,
      payment: 0,
      extra: 0,
    });
    expect(readLoanSettings('not json')).toEqual({
      rate: 0,
      payment: 0,
      extra: 0,
    });
  });

  it('reads saved settings', () => {
    expect(
      readLoanSettings('{"rate":3.5,"payment":10000,"extra":2500}'),
    ).toEqual({ rate: 3.5, payment: 10000, extra: 2500 });
  });
});
