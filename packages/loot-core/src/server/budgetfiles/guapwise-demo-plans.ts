// GuapWise: who lives in the demo. Everything here is made up: a salary, a
// rent and plans in euros, and the same kind of life in Lagos, in naira.
import type { GwCountry } from '#shared/guapwise-country';
import type { GwTarget } from '#shared/guapwise-targets';

/** How many months the demo has before this one. */
export const PAST_MONTHS = 6;
export const INCOME = 'Income';

/** Amounts are in cents or kobo. */
type Amount = number | [low: number, high: number];

export type DemoCategory = {
  name: string;
  /** Assigned every month. */
  assigned: number;
  target?: GwTarget;
};

/** Something paid on the same days every month. */
type DemoHabit = {
  days: number[];
  amount: Amount;
  payees: string[];
  category: string;
  /** Only in these months, counted from the first one (0). */
  months?: number[];
};

type DemoPlanBill = {
  payee: string;
  amount: number;
  category: string;
} & ({ day: number } | { daysAhead: number });

export type DemoHolding = {
  name: string;
  ticker?: string;
  quantity: number;
  currency: string;
  /** In whole units; left out for the first one. */
  price?: number;
  today?: number;
};

export type DemoPlan = {
  currency: string;
  /** Prices end on this many cents or kobo. */
  step: number;
  /** Prices never have cents, so they are left out. */
  hidesCents: boolean;
  accounts: { current: string; savings: string; investments: string };
  salary: number;
  /** What the accounts hold before the first month. */
  start: { current: number; savings: number; investments: number };
  /**
   * What the investments are. The first one's price follows from what the
   * account is worth, so that it always adds up. "today" is how far a live
   * price rose or fell, in percent; without it, the price is typed by hand.
   */
  holdings: DemoHolding[];
  /** What the investments gain in a month. */
  growth: [low: number, high: number];
  /** What is left to place this month. */
  left: number;
  /** The category that gets whatever is left of the salary. */
  rest: string;
  groups: Array<{ name: string; categories: DemoCategory[] }>;
  habits: DemoHabit[];
  bills: DemoPlanBill[];
  /** Something paid in four, the first payment eight days ago. */
  payInFour: {
    shop: string;
    provider: string;
    total: number;
    category: string;
  };
};

/** The last day of the month so many months from now. */
type EndOfMonth = (monthsAhead: number) => string;

function monthly(amount: number, mode: GwTarget['mode'] = 'set-aside') {
  return { cadence: 'monthly', amount, mode, day: null } satisfies GwTarget;
}

/** A one-off goal, on course for the end of a month still to come. */
function saving(assigned: number, monthsAhead: number, end: EndOfMonth) {
  return {
    cadence: 'custom',
    amount: assigned * (PAST_MONTHS + 1 + monthsAhead),
    mode: 'balance',
    due: end(monthsAhead),
    repeat: null,
  } satisfies GwTarget;
}

const RAINY_DAYS = '🛟 Rainy days';

function euroPlan(end: EndOfMonth): DemoPlan {
  const CLOTHES = '👟 Clothes';
  return {
    currency: 'EUR',
    step: 1,
    hidesCents: false,
    accounts: {
      current: 'Current account',
      savings: 'Savings',
      investments: 'Investments',
    },
    salary: 176000,
    start: { current: 60000, savings: 150000, investments: 240000 },
    holdings: [
      {
        name: 'World shares fund',
        ticker: 'WORLD',
        quantity: 16,
        currency: 'EUR',
        today: 0.8,
      },
      {
        name: 'Northwind Bikes',
        ticker: 'BIKE',
        quantity: 12,
        currency: 'EUR',
        price: 38.5,
        today: -0.6,
      },
    ],
    growth: [2000, 9000],
    left: 3707,
    rest: RAINY_DAYS,
    groups: [
      {
        name: 'Every month',
        categories: [
          { name: '🏠 Rent', assigned: 72000, target: monthly(72000) },
          { name: '💡 Electricity', assigned: 5800, target: monthly(5800) },
          {
            name: '🌐 Internet and phone',
            assigned: 3999,
            target: monthly(3999),
          },
          { name: '🚇 Travel pass', assigned: 5200, target: monthly(5200) },
        ],
      },
      {
        name: 'Day to day',
        categories: [
          {
            name: '🛒 Groceries',
            assigned: 28000,
            target: monthly(28000, 'refill'),
          },
          {
            name: '🍜 Eating out',
            assigned: 12000,
            target: monthly(12000, 'refill'),
          },
          {
            name: '☕ Coffee',
            assigned: 3000,
            target: monthly(3000, 'refill'),
          },
          { name: '🎬 Films and gigs', assigned: 4500, target: monthly(4500) },
          { name: CLOTHES, assigned: 4500, target: monthly(4500) },
        ],
      },
      {
        name: 'Later on',
        categories: [
          { name: '✈️ Lisbon', assigned: 10000, target: saving(10000, 5, end) },
          {
            name: '💻 New laptop',
            assigned: 11000,
            target: saving(11000, 4, end),
          },
          // €10 short: the one category that still needs money
          { name: '🎁 Birthdays', assigned: 2500, target: monthly(3500) },
          { name: RAINY_DAYS, assigned: 0 },
        ],
      },
    ],
    habits: [
      {
        days: [2],
        amount: 72000,
        payees: ['Landlord'],
        category: '🏠 Rent',
      },
      {
        days: [3],
        amount: 5200,
        payees: ['City transport'],
        category: '🚇 Travel pass',
      },
      {
        days: [18],
        amount: 3999,
        payees: ['Internet provider'],
        category: '🌐 Internet and phone',
      },
      {
        days: [22],
        amount: [5200, 5800],
        payees: ['Power company'],
        category: '💡 Electricity',
      },
      {
        days: [3, 6, 9, 12, 15, 19, 22, 26, 28],
        amount: [2200, 3100],
        payees: ['Corner market', 'Green grocer', 'Saturday market', 'Bakery'],
        category: '🛒 Groceries',
      },
      {
        days: [4, 11, 17, 25],
        amount: [1900, 2900],
        payees: ['Noodle bar', 'Pizza place', 'Sushi counter'],
        category: '🍜 Eating out',
      },
      {
        days: [2, 5, 7, 10, 13, 16, 20, 24],
        amount: [240, 370],
        payees: ['Coffee corner'],
        category: '☕ Coffee',
      },
      {
        days: [9],
        amount: [1400, 2400],
        payees: ['City cinema'],
        category: '🎬 Films and gigs',
      },
      {
        days: [20],
        amount: 1199,
        payees: ['Film streaming'],
        category: '🎬 Films and gigs',
      },
      // Every third month, once enough is put aside
      {
        days: [14],
        amount: 3250,
        payees: ['Bookshop'],
        category: '🎁 Birthdays',
        months: [2, 5],
      },
      {
        days: [16],
        amount: [7000, 8500],
        payees: ['Second-hand shop'],
        category: CLOTHES,
        months: [2, 5],
      },
    ],
    bills: [
      { payee: 'Salary', amount: 176000, category: INCOME, day: 1 },
      { payee: 'Landlord', amount: -72000, category: '🏠 Rent', day: 2 },
      {
        payee: 'City transport',
        amount: -5200,
        category: '🚇 Travel pass',
        day: 3,
      },
      {
        payee: 'Internet provider',
        amount: -3999,
        category: '🌐 Internet and phone',
        day: 18,
      },
      {
        payee: 'Film streaming',
        amount: -1199,
        category: '🎬 Films and gigs',
        day: 20,
      },
      {
        payee: 'Power company',
        amount: -5800,
        category: '💡 Electricity',
        day: 22,
      },
      {
        payee: 'Dinner with Ada',
        amount: -2800,
        category: '🍜 Eating out',
        daysAhead: 6,
      },
      { payee: 'Haircut', amount: -1200, category: CLOTHES, daysAhead: 9 },
    ],
    payInFour: {
      shop: 'Shoe shop',
      provider: 'Klarna',
      total: 11600,
      category: CLOTHES,
    },
  };
}

/** Naira in kobo, the way amounts are kept. */
const naira = (amount: number) => amount * 100;

function nigerianPlan(end: EndOfMonth): DemoPlan {
  const RENT = '🏠 Rent';
  const LIGHT = '💡 Light';
  const FUEL = '⛽ Fuel and generator';
  const DATA = '📱 Airtime and data';
  const TRANSPORT = '🚌 Transport';
  const FOOD = '🛒 Foodstuff';
  const OUT = '🍛 Eating out';
  const FUN = '🎬 Enjoyment';
  const CLOTHES = '👗 Clothes and hair';
  const FAMILY = '👪 Family support';
  const GIVING = '🙏 Giving';
  const PARTIES = '🎊 Parties and aso ebi';
  const AJO = '🤝 Ajo';
  return {
    currency: 'NGN',
    step: naira(50),
    hidesCents: true,
    accounts: {
      current: 'Bank account',
      savings: 'Savings',
      investments: 'Investments',
    },
    salary: naira(480_000),
    start: {
      current: naira(110_000),
      savings: naira(250_000),
      investments: naira(300_000),
    },
    holdings: [
      {
        name: 'US shares fund',
        ticker: 'USA',
        quantity: 2.5,
        currency: 'USD',
        today: 0.8,
      },
      {
        name: 'Lagos Cement',
        quantity: 150,
        currency: 'NGN',
        price: 620,
      },
    ],
    growth: [naira(3_000), naira(14_000)],
    left: naira(12_500),
    rest: RAINY_DAYS,
    groups: [
      {
        name: 'Bills',
        categories: [
          // Paid once a year: ₦100,000 a month gets there
          {
            name: RENT,
            assigned: naira(100_000),
            target: {
              cadence: 'yearly',
              amount: naira(1_200_000),
              mode: 'set-aside',
              due: end(5),
            },
          },
          {
            name: LIGHT,
            assigned: naira(20_000),
            target: monthly(naira(20_000)),
          },
          {
            name: FUEL,
            assigned: naira(26_000),
            target: monthly(naira(26_000)),
          },
          {
            name: DATA,
            assigned: naira(12_000),
            target: monthly(naira(12_000)),
          },
        ],
      },
      {
        name: 'Day to day',
        categories: [
          {
            name: FOOD,
            assigned: naira(76_000),
            target: monthly(naira(76_000), 'refill'),
          },
          {
            name: TRANSPORT,
            assigned: naira(40_000),
            target: monthly(naira(40_000), 'refill'),
          },
          {
            name: OUT,
            assigned: naira(24_000),
            target: monthly(naira(24_000), 'refill'),
          },
          {
            name: FUN,
            assigned: naira(14_000),
            target: monthly(naira(14_000)),
          },
          {
            name: CLOTHES,
            assigned: naira(18_000),
            target: monthly(naira(18_000)),
          },
        ],
      },
      {
        name: 'Family and friends',
        categories: [
          {
            name: FAMILY,
            assigned: naira(40_000),
            target: monthly(naira(40_000)),
          },
          {
            name: GIVING,
            assigned: naira(15_000),
            target: monthly(naira(15_000)),
          },
          // ₦5,000 short: the one category that still needs money
          {
            name: PARTIES,
            assigned: naira(10_000),
            target: monthly(naira(15_000)),
          },
        ],
      },
      {
        name: 'Later on',
        categories: [
          {
            name: AJO,
            assigned: naira(20_000),
            target: monthly(naira(20_000)),
          },
          {
            name: '💻 New laptop',
            assigned: naira(25_000),
            target: saving(naira(25_000), 9, end),
          },
          { name: RAINY_DAYS, assigned: 0 },
        ],
      },
    ],
    habits: [
      {
        days: [3, 17],
        amount: [naira(9_000), naira(10_000)],
        payees: ['Prepaid meter'],
        category: LIGHT,
      },
      {
        days: [6, 20],
        amount: [naira(12_000), naira(13_000)],
        payees: ['Filling station'],
        category: FUEL,
      },
      {
        days: [2],
        amount: naira(8_000),
        payees: ['Monthly data'],
        category: DATA,
      },
      {
        days: [9, 23],
        amount: naira(2_000),
        payees: ['Airtime'],
        category: DATA,
      },
      {
        days: [2, 6, 10, 14, 18, 23, 27],
        amount: [naira(9_000), naira(10_800)],
        payees: ['Market', 'Supermarket', 'Foodstuff seller', 'Bakery'],
        category: FOOD,
      },
      {
        days: [2, 5, 9, 12, 16, 19, 23, 26],
        amount: [naira(4_100), naira(5_000)],
        payees: ['Bus', 'Ride home'],
        category: TRANSPORT,
      },
      {
        days: [4, 12, 18, 25],
        amount: [naira(4_800), naira(6_000)],
        payees: ['Suya spot', 'Shawarma place', 'Buka'],
        category: OUT,
      },
      {
        days: [11],
        amount: [naira(7_500), naira(9_500)],
        payees: ['Cinema'],
        category: FUN,
      },
      {
        days: [20],
        amount: naira(4_500),
        payees: ['Film streaming'],
        category: FUN,
      },
      { days: [5], amount: naira(40_000), payees: ['Mum'], category: FAMILY },
      {
        days: [7],
        amount: naira(15_000),
        payees: ['Donation'],
        category: GIVING,
      },
      {
        days: [28],
        amount: naira(20_000),
        payees: ['Ajo group'],
        category: AJO,
      },
      // Every third month, once enough is put aside
      {
        days: [14],
        amount: naira(27_000),
        payees: ['Aso ebi'],
        category: PARTIES,
        months: [2, 5],
      },
      {
        days: [16],
        amount: [naira(42_000), naira(52_000)],
        payees: ['Tailor'],
        category: CLOTHES,
        months: [2, 5],
      },
    ],
    bills: [
      { payee: 'Salary', amount: naira(480_000), category: INCOME, day: 1 },
      {
        payee: 'Monthly data',
        amount: naira(-8_000),
        category: DATA,
        day: 2,
      },
      { payee: 'Mum', amount: naira(-40_000), category: FAMILY, day: 5 },
      {
        payee: 'Film streaming',
        amount: naira(-4_500),
        category: FUN,
        day: 20,
      },
      { payee: 'Ajo group', amount: naira(-20_000), category: AJO, day: 28 },
      {
        payee: 'Dinner with Ada',
        amount: naira(-6_000),
        category: OUT,
        daysAhead: 6,
      },
      {
        payee: 'Hair appointment',
        amount: naira(-8_000),
        category: CLOTHES,
        daysAhead: 9,
      },
    ],
    payInFour: {
      shop: 'Shoe shop',
      provider: 'Shoe shop',
      total: naira(60_000),
      category: CLOTHES,
    },
  };
}

export function demoPlan(country: GwCountry | null, end: EndOfMonth) {
  return country === 'NG' ? nigerianPlan(end) : euroPlan(end);
}
