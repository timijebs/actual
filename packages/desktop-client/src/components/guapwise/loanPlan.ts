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
  /** Null: with the first payment still to come. */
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
 * The first payment still to come: next month, or later for a loan whose
 * repayments start later. One that has been running for a while started in
 * the past.
 */
export function firstPaymentMonth(
  startMonth: string | null,
  thisMonth: string,
): string {
  const nextMonth = monthUtils.addMonths(thisMonth, 1);
  return startMonth != null && startMonth > nextMonth ? startMonth : nextMonth;
}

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
  const firstPayment = firstPaymentMonth(startMonth, fromMonth);
  const oneTimeIn = oneTime > 0 ? (oneTimeMonth ?? firstPayment) : null;
  const monthlyRate = Math.max(0, annualRate) / 100 / 12;
  const monthly = Math.max(0, payment) + Math.max(0, extra);
  if (monthly <= 0 && oneTime <= 0) return never([owed]);

  let balance = owed;
  let interest = 0;
  const balances = [owed];
  if (oneTimeIn === fromMonth) {
    balance -= oneTime;
    if (balance <= 0) {
      return { months: 0, payoffMonth: fromMonth, interest, balances: [0] };
    }
  }
  for (let index = 1; index <= MAX_MONTHS; index++) {
    const month = monthUtils.addMonths(fromMonth, index);
    const isRepaying = month >= firstPayment;
    const charge =
      isRepaying || accruesBeforeStart ? Math.round(balance * monthlyRate) : 0;
    let paid = isRepaying ? monthly : 0;
    if (month === oneTimeIn) {
      paid += oneTime;
    }
    // Once repayments run, a payment that doesn't cover the interest never
    // clears the loan, unless a one-off is still to bring it down.
    const isOneTimeAhead = oneTimeIn != null && oneTimeIn > month;
    if (isRepaying && !isOneTimeAhead && paid <= charge) {
      return never(balances);
    }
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

/** The loans that count on the savings of this category. */
export function loansSavedForIn(
  categoryId: string,
  prefs: Readonly<Record<string, string | undefined>>,
): string[] {
  const prefix = 'guapwise-loan-';
  return Object.entries(prefs)
    .filter(
      ([key, value]) =>
        key.startsWith(prefix) &&
        readLoanSettings(value).savingsCategoryId === categoryId,
    )
    .map(([key]) => key.slice(prefix.length));
}

export type RepaySource = { accountId: string; amount: number };

/**
 * Which accounts pay a loan back with its savings, and how much each. An
 * account in the budget gives at most what the category still has, or the
 * category would end up overspent; money already moved out of the budget
 * (an investment account) comes straight from there.
 */
export function repaySources({
  amount,
  available,
  accounts,
}: {
  /** What is owed, or less when less is set aside. */
  amount: number;
  /** What the savings category has available. */
  available: number;
  accounts: ReadonlyArray<{
    id: string;
    isOffBudget: boolean;
    balance: number;
  }>;
}): RepaySource[] {
  let left = Math.max(0, amount);
  let inCategory = Math.max(0, available);
  const sources: RepaySource[] = [];
  const inBudgetFirst = [
    ...accounts.filter(account => !account.isOffBudget),
    ...accounts.filter(account => account.isOffBudget),
  ];
  for (const { id, isOffBudget, balance } of inBudgetFirst) {
    const most = isOffBudget ? balance : Math.min(balance, inCategory);
    const take = Math.min(left, most);
    if (take <= 0) continue;
    sources.push({ accountId: id, amount: take });
    left -= take;
    if (!isOffBudget) inCategory -= take;
  }
  return sources;
}

/**
 * A category's usual accounts after another one was picked to keep a loan's
 * savings in: it takes the place of the one shown before.
 */
export function withKeptAccount(
  ids: readonly string[],
  shown: string | null,
  picked: string | null,
): string[] {
  if (shown === picked) return [...ids];
  const others = ids.filter(id => id !== shown && id !== picked);
  if (!picked) return others;
  const at = shown ? ids.indexOf(shown) : -1;
  const before =
    at === -1
      ? others.length
      : ids.slice(0, at).filter(id => id !== picked).length;
  return [...others.slice(0, before), picked, ...others.slice(before)];
}

/** The month before repayments start, when the savings should be ready. */
export function savingsDueDate(startMonth: string): string {
  return monthUtils.lastDayOfMonth(monthUtils.subMonths(startMonth, 1));
}
