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
  /** The savings category kept to repay this loan (Emergency moat). */
  savingsCategoryId: string | null;
  /** What was chosen when repayments came near: pay with savings or monthly. */
  repayChoice: 'savings' | 'monthly' | null;
};

export const emptyLoanSettings: LoanSettings = {
  rate: 0,
  payment: 0,
  extra: 0,
  oneTime: 0,
  oneTimeMonth: null,
  startMonth: null,
  accruesBeforeStart: false,
  savingsCategoryId: null,
  repayChoice: null,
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
      savingsCategoryId:
        typeof field('savingsCategoryId') === 'string' &&
        field('savingsCategoryId') !== ''
          ? (field('savingsCategoryId') as string)
          : null,
      repayChoice:
        field('repayChoice') === 'savings' || field('repayChoice') === 'monthly'
          ? (field('repayChoice') as 'savings' | 'monthly')
          : null,
    };
  } catch {
    return emptyLoanSettings;
  }
}

export type SavingsCoverage = {
  /** What the savings cover of the debt, at most all of it. */
  covered: number;
  /** Debt left after the savings. */
  left: number;
  /** Months still to save before repayments start; null without a start. */
  monthsToGo: number | null;
  /**
   * What to add each month to cover the whole debt by the month before
   * repayments start; null without a start, 0 once covered.
   */
  perMonth: number | null;
};

/**
 * How much of a loan the savings kept for it already cover, and what is
 * still to put aside each month to cover it all before repayments start.
 */
export function savingsCoverage({
  owed,
  saved,
  startMonth,
  currentMonth,
}: {
  owed: number;
  saved: number;
  startMonth: string | null;
  currentMonth: string;
}): SavingsCoverage {
  const covered = Math.max(0, Math.min(owed, saved));
  const left = Math.max(0, owed - covered);
  if (startMonth == null || startMonth <= currentMonth) {
    return { covered, left, monthsToGo: null, perMonth: null };
  }
  // This month counts: money can still be put aside in it.
  const monthsToGo = monthUtils.differenceInCalendarMonths(
    startMonth,
    currentMonth,
  );
  return {
    covered,
    left,
    monthsToGo,
    perMonth: left === 0 ? 0 : Math.ceil(left / Math.max(1, monthsToGo)),
  };
}

/**
 * Whether to ask "repay with savings, or start monthly payments?": from
 * the month before repayments start, until a choice is made or the start
 * month is over.
 */
export function isRepayChoiceDue(
  settings: Pick<
    LoanSettings,
    'startMonth' | 'repayChoice' | 'savingsCategoryId'
  >,
  currentMonth: string,
): boolean {
  const { startMonth, repayChoice, savingsCategoryId } = settings;
  if (startMonth == null || repayChoice != null || !savingsCategoryId) {
    return false;
  }
  return (
    currentMonth >= monthUtils.subMonths(startMonth, 1) &&
    currentMonth <= startMonth
  );
}

/** The month before repayments start, when the savings should be ready. */
export function savingsDueDate(startMonth: string): string {
  return monthUtils.lastDayOfMonth(monthUtils.subMonths(startMonth, 1));
}
