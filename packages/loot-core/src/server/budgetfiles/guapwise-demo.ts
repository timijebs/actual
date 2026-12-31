// GuapWise: the budget behind "Try the demo". A person with a salary, a rent
// and plans, whose dates always fit the day it is opened: seven months of
// payments up to today, bills still to come, €37.07 left to place and one
// category a little short, so there is something to do.
import { v4 as uuidv4 } from 'uuid';

import * as budgetActions from '#server/budget/actions';
import * as budget from '#server/budget/base';
import * as db from '#server/db';
import { runMutator } from '#server/mutators';
import { createSchedule } from '#server/schedules/app';
import { createPayInNPlan } from '#server/schedules/guapwise-pay-in-n';
import * as sheet from '#server/sheet';
import { batchMessages } from '#server/sync';
import { batchUpdateTransactions } from '#server/transactions';
import {
  getRuleIdFromScheduleId,
  updateRule,
} from '#server/transactions/transaction-rules';
import { instalmentDates } from '#shared/guapwise-pay-in-n';
import type { GwTarget } from '#shared/guapwise-targets';
import * as monthUtils from '#shared/months';
import type { SyncedPrefs } from '#types/prefs';

/** How many months there are before this one. */
const PAST_MONTHS = 6;
/** What is left to place this month, in cents. */
export const LEFT_TO_PLACE = 3707;

type DemoCategory = {
  name: string;
  /** Assigned every month, in cents. */
  assigned: number;
  target?: GwTarget;
};
type DemoPayment = {
  account: 'current' | 'savings' | 'investments';
  date: string;
  amount: number;
  payee: string;
  category?: string;
  notes?: string;
};
type DemoBill = {
  payee: string;
  amount: number;
  category: string;
  date: string;
  monthly: boolean;
};

const INCOME = 'Income';
const RAINY_DAYS = '🛟 Rainy days';
const CLOTHES = '👟 Clothes';
const SALARY = 176000;
/** What the two accounts hold before the first month, in cents. */
const START = { current: 60000, savings: 150000 };

function monthly(amount: number, mode: GwTarget['mode'] = 'set-aside') {
  return { cadence: 'monthly', amount, mode, day: null } satisfies GwTarget;
}

function groupsFor(thisMonth: string) {
  /** A one-off goal, on course for the end of a month still to come. */
  const saving = (assigned: number, monthsAhead: number): GwTarget => ({
    cadence: 'custom',
    amount: assigned * (PAST_MONTHS + 1 + monthsAhead),
    mode: 'balance',
    due: monthUtils.getMonthEnd(
      monthUtils.addMonths(thisMonth, monthsAhead) + '-01',
    ),
    repeat: null,
  });
  return [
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
        { name: '☕ Coffee', assigned: 3000, target: monthly(3000, 'refill') },
        { name: '🎬 Films and gigs', assigned: 4500, target: monthly(4500) },
        { name: CLOTHES, assigned: 4500, target: monthly(4500) },
      ],
    },
    {
      name: 'Later on',
      categories: [
        { name: '✈️ Lisbon', assigned: 10000, target: saving(10000, 5) },
        { name: '💻 New laptop', assigned: 11000, target: saving(11000, 4) },
        // €10 short: the one category that still needs money
        { name: '🎁 Birthdays', assigned: 2500, target: monthly(3500) },
        // Gets whatever is left of the salary
        { name: RAINY_DAYS, assigned: 0 },
      ],
    },
  ] satisfies Array<{ name: string; categories: DemoCategory[] }>;
}

/** The same "random" numbers every time, from 0 up to 1. */
function randomNumbers() {
  let seed = 7;
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

/** Everything in the demo, as plain data. Pure, so any day can be tested. */
export function demoBudget(today: string) {
  const thisMonth = monthUtils.monthFromDate(today);
  const months = monthUtils.rangeInclusive(
    monthUtils.subMonths(thisMonth, PAST_MONTHS),
    thisMonth,
  );
  const groups = groupsFor(thisMonth);
  const categories: DemoCategory[] = groups.flatMap(group => group.categories);

  /** Trainers paid in four, the first payment eight days ago. */
  const payInFour = {
    shop: 'Shoe shop',
    provider: 'Klarna',
    total: 11600,
    count: 4,
    every: 'month' as const,
    date: monthUtils.subDays(today, 8),
    category: CLOTHES,
  };
  const instalments = instalmentDates(
    payInFour.date,
    payInFour.count,
    payInFour.every,
  );

  const assigned = months.map((month, i) => {
    // An instalment comes on top of what the category usually gets
    const due = instalments.filter(date => date.startsWith(month)).length;
    const amounts = categories.map(({ name, assigned: usual }) => ({
      name,
      amount:
        name === CLOTHES
          ? usual + (due * payInFour.total) / payInFour.count
          : usual,
    }));
    const placed = amounts.reduce((sum, { amount }) => sum + amount, 0);
    const money = SALARY + (i === 0 ? START.current + START.savings : 0);
    const left = month === thisMonth ? LEFT_TO_PLACE : 0;
    return {
      month,
      amounts: amounts.map(each =>
        each.name === RAINY_DAYS
          ? { ...each, amount: money - placed - left }
          : each,
      ),
    };
  });

  const random = randomNumbers();
  const between = (low: number, high: number) =>
    Math.round(low + random() * (high - low));
  const oneOf = (names: string[]) => names[Math.floor(random() * names.length)];

  const all: DemoPayment[] = [];
  const spend = (
    month: string,
    day: number,
    amount: number,
    payee: string,
    category: string,
  ) =>
    all.push({
      account: 'current',
      date: monthUtils.addDays(month + '-01', day - 1),
      amount: -amount,
      payee,
      category,
    });

  all.push(
    {
      account: 'current',
      date: months[0] + '-01',
      amount: START.current,
      payee: 'Starting Balance',
      category: INCOME,
    },
    {
      account: 'savings',
      date: months[0] + '-01',
      amount: START.savings,
      payee: 'Starting Balance',
      category: INCOME,
    },
    {
      account: 'investments',
      date: months[0] + '-01',
      amount: 240000,
      payee: 'Starting Balance',
    },
  );
  months.forEach((month, i) => {
    all.push({
      account: 'current',
      date: month + '-01',
      amount: SALARY,
      payee: 'Salary',
      category: INCOME,
    });
    spend(month, 2, 72000, 'Landlord', '🏠 Rent');
    spend(month, 3, 5200, 'City transport', '🚇 Travel pass');
    spend(month, 18, 3999, 'Internet provider', '🌐 Internet and phone');
    spend(month, 22, between(5200, 5800), 'Power company', '💡 Electricity');
    for (const day of [3, 6, 9, 12, 15, 19, 22, 26, 28]) {
      spend(
        month,
        day,
        between(2200, 3100),
        oneOf(['Corner market', 'Green grocer', 'Saturday market', 'Bakery']),
        '🛒 Groceries',
      );
    }
    for (const day of [4, 11, 17, 25]) {
      spend(
        month,
        day,
        between(1900, 2900),
        oneOf(['Noodle bar', 'Pizza place', 'Sushi counter']),
        '🍜 Eating out',
      );
    }
    for (const day of [2, 5, 7, 10, 13, 16, 20, 24]) {
      spend(month, day, between(240, 370), 'Coffee corner', '☕ Coffee');
    }
    spend(month, 9, between(1400, 2400), 'City cinema', '🎬 Films and gigs');
    spend(month, 20, 1199, 'Film streaming', '🎬 Films and gigs');
    // Every third month, once enough is put aside
    if (i === 2 || i === 5) {
      spend(month, 14, 3250, 'Bookshop', '🎁 Birthdays');
      spend(month, 16, between(7000, 8500), 'Second-hand shop', CLOTHES);
    }
    all.push({
      account: 'investments',
      date: monthUtils.addDays(month + '-01', 27),
      amount: between(2000, 9000),
      payee: 'Change in value',
    });
  });

  // One monthly bill's next date: later than today, the day it falls on
  const next = (day: number) => {
    const date = monthUtils.addDays(thisMonth + '-01', day - 1);
    return date > today
      ? date
      : monthUtils.addMonths(date, 1).slice(0, 7) + date.slice(7);
  };
  const bill = (
    payee: string,
    amount: number,
    category: string,
    day: number,
  ): DemoBill => ({ payee, amount, category, date: next(day), monthly: true });
  const once = (
    payee: string,
    amount: number,
    category: string,
    daysAhead: number,
  ): DemoBill => ({
    payee,
    amount,
    category,
    date: monthUtils.addDays(today, daysAhead),
    monthly: false,
  });

  return {
    groups,
    assigned,
    payments: all.filter(payment => payment.date <= today),
    bills: [
      bill('Salary', SALARY, INCOME, 1),
      bill('Landlord', -72000, '🏠 Rent', 2),
      bill('City transport', -5200, '🚇 Travel pass', 3),
      bill('Internet provider', -3999, '🌐 Internet and phone', 18),
      bill('Film streaming', -1199, '🎬 Films and gigs', 20),
      bill('Power company', -5800, '💡 Electricity', 22),
      once('Dinner with Ada', -2800, '🍜 Eating out', 6),
      once('Haircut', -1200, CLOTHES, 9),
    ],
    payInFour,
  };
}

/** Fills a new, empty budget file with the demo. */
export async function fillDemoBudget(prefs: Partial<SyncedPrefs> = {}) {
  const demo = demoBudget(monthUtils.currentDay());
  const accountIds: Record<string, string> = {};
  const categoryIds: Record<string, string> = {};
  const payeeIds: Record<string, string> = {};

  // One transaction for it all: in the browser, every statement outside one
  // is its own lock and commit on the stored file.
  await db.asyncTransaction(
    async () => {
      await runMutator(() =>
        batchMessages(async () => {
          const old = await db.all<Pick<db.DbCategoryGroup, 'id'>>(
            'SELECT id FROM category_groups WHERE is_income = 0 AND tombstone = 0',
          );
          for (const group of old) {
            await db.deleteCategoryGroup(group);
          }
        }),
      );
      await runMutator(async () => {
        const income = await db.first<Pick<db.DbCategory, 'id'>>(
          `SELECT id FROM categories WHERE is_income = 1 AND tombstone = 0
       ORDER BY sort_order, id`,
        );
        if (income) {
          categoryIds[INCOME] = income.id;
        }
        for (const group of demo.groups) {
          const groupId = await db.insertCategoryGroup({
            name: group.name,
            is_income: 0,
          });
          for (const { name } of group.categories) {
            categoryIds[name] = await db.insertCategory(
              { name, cat_group: groupId, is_income: 0 },
              { atEnd: true },
            );
          }
        }
        for (const [key, name, offbudget] of [
          ['current', 'Current account', 0],
          ['savings', 'Savings', 0],
          ['investments', 'Investments', 1],
        ] as const) {
          accountIds[key] = await db.insertAccount({ name, offbudget });
          await db.insertPayee({ name: '', transfer_acct: accountIds[key] });
        }
        const names = [...demo.payments, ...demo.bills].map(
          ({ payee }) => payee,
        );
        for (const name of new Set(names)) {
          payeeIds[name] = await db.insertPayee({ name });
        }
      });

      await runMutator(() =>
        batchUpdateTransactions({
          added: demo.payments.map(payment => ({
            id: uuidv4(),
            account: accountIds[payment.account],
            date: payment.date,
            amount: payment.amount,
            payee: payeeIds[payment.payee],
            category: payment.category
              ? categoryIds[payment.category]
              : undefined,
            cleared: true,
            starting_balance_flag: payment.payee === 'Starting Balance',
          })),
        }),
      );

      await runMutator(async () => {
        const values: Record<string, string | undefined> = {
          ...prefs,
          defaultCurrencyCode: 'EUR',
          currencySymbolPosition: 'before',
        };
        for (const group of demo.groups) {
          for (const category of group.categories as DemoCategory[]) {
            if (category.target) {
              values[`guapwise-target-${categoryIds[category.name]}`] =
                JSON.stringify(category.target);
            }
          }
        }
        for (const [id, value] of Object.entries(values)) {
          if (value) {
            await db.update('preferences', { id, value });
          }
        }
        for (const {
          payee,
          amount,
          category,
          date,
          monthly: repeats,
        } of demo.bills) {
          const scheduleId = await createSchedule({
            schedule: { name: payee, posts_transaction: false },
            conditions: [
              { op: 'is', field: 'payee', value: payeeIds[payee] },
              { op: 'is', field: 'account', value: accountIds.current },
              {
                op: 'is',
                field: 'date',
                value: repeats
                  ? {
                      start: date,
                      frequency: 'monthly',
                      patterns: [],
                      skipWeekend: false,
                      weekendSolveMode: 'after',
                    }
                  : date,
              },
              { op: 'isapprox', field: 'amount', value: amount },
            ],
          });
          const id = await getRuleIdFromScheduleId(scheduleId);
          await updateRule({
            id,
            actions: [
              { op: 'link-schedule', value: scheduleId },
              { op: 'set', field: 'category', value: categoryIds[category] },
            ],
          });
        }
        await createPayInNPlan({
          ...demo.payInFour,
          bankAccount: accountIds.current,
          category: categoryIds[demo.payInFour.category],
        });
      });
    },
    { immediate: true },
  );

  await sheet.reloadSpreadsheet(db);
  await budget.createAllBudgets();
  await runMutator(() =>
    batchMessages(async () => {
      for (const { month, amounts } of demo.assigned) {
        for (const { name, amount } of amounts) {
          await budgetActions.setBudget({
            month,
            category: categoryIds[name],
            amount,
          });
        }
      }
    }),
  );
  await sheet.waitOnSpreadsheet();
}
