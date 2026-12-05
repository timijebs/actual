/** What paying a loan off looks like at a given monthly payment. */
export type LoanPayoff = {
  /** Months until the balance reaches zero; null when it never does. */
  months: number | null;
  /** Interest paid over those months, in integer cents. */
  interest: number;
};

/** Stop after 100 years: anything longer is "never" for a household loan. */
const MAX_MONTHS = 1200;

/**
 * Pays `owed` (integer cents, positive) down month by month: interest is
 * added at `annualRate` percent a year, then `payment` cents come off.
 */
export function payoff(
  owed: number,
  annualRate: number,
  payment: number,
): LoanPayoff {
  if (owed <= 0) return { months: 0, interest: 0 };
  if (payment <= 0) return { months: null, interest: 0 };

  const monthlyRate = Math.max(0, annualRate) / 100 / 12;
  let balance = owed;
  let interest = 0;
  for (let month = 1; month <= MAX_MONTHS; month++) {
    const charge = Math.round(balance * monthlyRate);
    // A payment that doesn't even cover the interest never clears the loan.
    if (payment <= charge) return { months: null, interest: 0 };
    interest += charge;
    balance += charge - payment;
    if (balance <= 0) return { months: month, interest };
  }
  return { months: null, interest: 0 };
}

/** The settings saved for each loan account. */
export type LoanSettings = {
  /** Yearly interest rate, in percent. */
  rate: number;
  /** The usual monthly payment, in integer cents. */
  payment: number;
  /** The extra paid on top each month, in integer cents. */
  extra: number;
};

export function readLoanSettings(value: string | undefined): LoanSettings {
  const fallback = { rate: 0, payment: 0, extra: 0 };
  if (!value) return fallback;
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== 'object' || parsed === null) return fallback;
    const read = (key: string) => {
      const field: unknown = Reflect.get(parsed, key);
      return typeof field === 'number' && Number.isFinite(field) ? field : 0;
    };
    return {
      rate: read('rate'),
      payment: read('payment'),
      extra: read('extra'),
    };
  } catch {
    return fallback;
  }
}
