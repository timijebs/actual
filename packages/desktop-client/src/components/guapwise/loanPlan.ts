import * as monthUtils from '@actual-app/core/shared/months';

/** Stop after 100 years: anything longer is "never" for a household loan. */
const MAX_MONTHS = 1200;

/** What paying a loan off looks like under one plan. */
export type LoanRun = {
  /** Months from now until the balance reaches zero; null when it never does. */
  months: number | null;
  /** The month the last payment lands in ("2029-06"); null when never. */
  payoffMonth: string | null;
  /** Interest paid on the way, in integer cents. */
  interest: number;
  /**
   * What is still owed at the end of each month, starting with now. It ends
   * at zero once paid off (or stops at the 100-year cap).
   */
  balances: number[];
};

export type LoanPlanInput = {
  /** Still owed now, in integer cents (positive). */
  owed: number;
  /** Yearly interest rate, in percent. */
  annualRate: number;
  /** The usual monthly payment, in integer cents. */
  payment: number;
  /** Paid on top of the usual payment each month, in integer cents. */
  extra?: number;
  /** One payment on top, once, in integer cents. */
  oneTime?: number;
  oneTimeMonth?: string | null;
  /** This month ("2026-12"). Payments and interest begin the month after. */
  fromMonth: string;
  /**
   * The first month a payment is due, for loans like a prêt d'honneur or a
   * student loan that start later. Null: from next month.
   */
  startMonth?: string | null;
  /** Whether interest builds up before repayments start. */
  accruesBeforeStart?: boolean;
};

/**
 * Pays a loan down month by month: each month interest is added (once it
 * runs), then that month's payment comes off (once repayments have started).
 */
export function simulate({
  owed,
  annualRate,
  payment,
  extra = 0,
  oneTime = 0,
  oneTimeMonth = null,
  fromMonth,
  startMonth = null,
  accruesBeforeStart = false,
}: LoanPlanInput): LoanRun {
  if (owed <= 0) {
    return { months: 0, payoffMonth: fromMonth, interest: 0, balances: [0] };
  }
  const never = (balances: number[]): LoanRun => ({
    months: null,
    payoffMonth: null,
    interest: 0,
    balances,
  });
  const firstPayment = startMonth ?? monthUtils.addMonths(fromMonth, 1);
  const monthlyRate = Math.max(0, annualRate) / 100 / 12;
  const monthly = Math.max(0, payment) + Math.max(0, extra);
  if (monthly <= 0 && oneTime <= 0) return never([owed]);

  let balance = owed;
  let interest = 0;
  const balances = [owed];
  for (let index = 1; index <= MAX_MONTHS; index++) {
    const month = monthUtils.addMonths(fromMonth, index);
    const isRepaying = month >= firstPayment;
    const charge =
      isRepaying || accruesBeforeStart ? Math.round(balance * monthlyRate) : 0;
    let paid = isRepaying ? monthly : 0;
    if (oneTime > 0 && month === (oneTimeMonth ?? firstPayment)) {
      paid += oneTime;
    }
    // Once repayments run, a payment that doesn't cover the interest never
    // clears the loan.
    if (isRepaying && paid <= charge) return never(balances);
    interest += charge;
    balance += charge - paid;
    if (balance <= 0) {
      balances.push(0);
      return { months: index, payoffMonth: month, interest, balances };
    }
    balances.push(balance);
  }
  return never(balances);
}

/** The settings saved for each loan account. */
export type LoanSettings = {
  /** Yearly interest rate, in percent. */
  rate: number;
  /** The usual monthly payment, in integer cents. */
  payment: number;
  /** The extra paid on top each month, in integer cents. */
  extra: number;
  /** A one-off extra payment, in integer cents. */
  oneTime: number;
  oneTimeMonth: string | null;
  /** The month repayments begin ("2027-10"); null when already running. */
  startMonth: string | null;
  accruesBeforeStart: boolean;
};

export const emptyLoanSettings: LoanSettings = {
  rate: 0,
  payment: 0,
  extra: 0,
  oneTime: 0,
  oneTimeMonth: null,
  startMonth: null,
  accruesBeforeStart: false,
};

const MONTH = /^\d{4}-\d{2}$/;

export function readLoanSettings(value: string | undefined): LoanSettings {
  if (!value) return emptyLoanSettings;
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== 'object' || parsed === null) {
      return emptyLoanSettings;
    }
    const field = (key: string): unknown => Reflect.get(parsed, key);
    const number = (key: string) => {
      const value = field(key);
      return typeof value === 'number' && Number.isFinite(value) ? value : 0;
    };
    const month = (key: string) => {
      const value = field(key);
      return typeof value === 'string' && MONTH.test(value) ? value : null;
    };
    return {
      rate: number('rate'),
      payment: number('payment'),
      extra: number('extra'),
      oneTime: number('oneTime'),
      oneTimeMonth: month('oneTimeMonth'),
      startMonth: month('startMonth'),
      accruesBeforeStart: field('accruesBeforeStart') === true,
    };
  } catch {
    return emptyLoanSettings;
  }
}
