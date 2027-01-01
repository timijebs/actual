// GuapWise: the budget behind "Try the demo". A person with a salary, a rent
// and plans (guapwise-demo-plans.ts), whose dates always fit the day it is
// opened: seven months of payments up to today, bills still to come, a little
// left to place and one category a little short, so there is something to do.
import { v4 as uuidv4 } from 'uuid';

import { applyMarketChanges } from '#server/accounts/guapwise-holdings';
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
import type { GwCountry } from '#shared/guapwise-country';
import { FX_RATES_PREF, serializeFxTable } from '#shared/guapwise-currency';
import {
  exampleTicker,
  HOLDINGS_PREF,
  marketChangeId,
  priceDigits,
  PRICES_PREF,
} from '#shared/guapwise-holdings';
import type { Holdings, SavedPrices } from '#shared/guapwise-holdings';
import { instalmentDates } from '#shared/guapwise-pay-in-n';
import * as monthUtils from '#shared/months';
import type { SyncedPrefs } from '#types/prefs';

import { demoPlan, INCOME, PAST_MONTHS } from './guapwise-demo-plans';
import type { DemoPlan } from './guapwise-demo-plans';

/** What GuapWise itself calls a day's rise or fall. */
const MARKET_CHANGE = 'Market change';

type DemoAccount = keyof DemoPlan['accounts'];
type DemoPayment = {
  account: DemoAccount;
  date: string;
  amount: number;
  payee: string;
  category?: string;
};
type DemoBill = {
  payee: string;
  amount: number;
  category: string;
  date: string;
  monthly: boolean;
};

/** The same "random" numbers every time, from 0 up to 1. */
function randomNumbers() {
  let seed = 7;
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

/** About what a dollar costs in naira; the real rate comes the day after. */
const NAIRA_PER_DOLLAR = 1400;

/**
 * What the investments are made of, worth `worth` at yesterday's prices.
 * Cash makes up for what the prices can't divide.
 */
function demoHoldings({ holdings, currency }: DemoPlan, worth: number) {
  const rate = (code: string) => (code === currency ? 1 : NAIRA_PER_DOLLAR);
  const others = holdings.reduce(
    (sum, { quantity, price = 0, currency: code }) =>
      sum + quantity * price * 100 * rate(code),
    0,
  );
  const [first] = holdings;
  const firstPrice =
    Math.floor(
      ((worth - others) * 0.98) / (first.quantity * rate(first.currency)),
    ) / 100;
  const priced = holdings.map(holding => ({
    ...holding,
    price: holding.price ?? firstPrice,
  }));
  const invested = priced.reduce(
    (sum, { quantity, price, currency: code }) =>
      sum + Math.round(quantity * price * 100 * rate(code)),
    0,
  );
  return {
    holdings: priced,
    cash: worth - invested,
    rates: { USD: 1 / NAIRA_PER_DOLLAR },
  };
}

/** Everything in the demo, as plain data. Pure, so any day can be tested. */
export function demoBudget(today: string, country: GwCountry | null = null) {
  const thisMonth = monthUtils.monthFromDate(today);
  const months = monthUtils.rangeInclusive(
    monthUtils.subMonths(thisMonth, PAST_MONTHS),
    thisMonth,
  );
  const plan = demoPlan(country, monthsAhead =>
    monthUtils.getMonthEnd(
      monthUtils.addMonths(thisMonth, monthsAhead) + '-01',
    ),
  );
  const { groups, start } = plan;
  const categories = groups.flatMap(group => group.categories);

  const payInFour = {
    ...plan.payInFour,
    count: 4,
    every: 'month' as const,
    date: monthUtils.subDays(today, 8),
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
        name === payInFour.category
          ? usual + (due * payInFour.total) / payInFour.count
          : usual,
    }));
    const placed = amounts.reduce((sum, { amount }) => sum + amount, 0);
    const money = plan.salary + (i === 0 ? start.current + start.savings : 0);
    const left = month === thisMonth ? plan.left : 0;
    return {
      month,
      amounts: amounts.map(each =>
        each.name === plan.rest
          ? { ...each, amount: money - placed - left }
          : each,
      ),
    };
  });

  const random = randomNumbers();
  const between = ([low, high]: [number, number]) =>
    Math.round((low + random() * (high - low)) / plan.step) * plan.step;
  const oneOf = (names: string[]) =>
    names.length === 1 ? names[0] : names[Math.floor(random() * names.length)];

  const all: DemoPayment[] = [];
  const startWith = (account: DemoAccount, category?: string) =>
    all.push({
      account,
      date: months[0] + '-01',
      amount: start[account],
      payee: 'Starting Balance',
      ...(category ? { category } : null),
    });
  startWith('current', INCOME);
  startWith('savings', INCOME);
  startWith('investments');

  months.forEach((month, i) => {
    all.push({
      account: 'current',
      date: month + '-01',
      amount: plan.salary,
      payee: 'Salary',
      category: INCOME,
    });
    for (const habit of plan.habits) {
      if (habit.months && !habit.months.includes(i)) {
        continue;
      }
      for (const day of habit.days) {
        const amount =
          typeof habit.amount === 'number'
            ? habit.amount
            : between(habit.amount);
        all.push({
          account: 'current',
          date: monthUtils.addDays(month + '-01', day - 1),
          amount: -amount,
          payee: oneOf(habit.payees),
          category: habit.category,
        });
      }
    }
    all.push({
      account: 'investments',
      date: monthUtils.addDays(month + '-01', 27),
      amount: between(plan.growth),
      payee: MARKET_CHANGE,
    });
  });

  const worth = all
    .filter(({ account, date }) => account === 'investments' && date <= today)
    .reduce((sum, { amount }) => sum + amount, 0);

  // One monthly bill's next date: later than today, the day it falls on
  const next = (day: number) => {
    const date = monthUtils.addDays(thisMonth + '-01', day - 1);
    return date > today
      ? date
      : monthUtils.addMonths(date, 1).slice(0, 7) + date.slice(7);
  };

  return {
    currency: plan.currency,
    hidesCents: plan.hidesCents,
    accounts: plan.accounts,
    /** What is left to place this month. */
    left: plan.left,
    groups,
    assigned,
    payments: all.filter(payment => payment.date <= today),
    bills: plan.bills.map(({ payee, amount, category, ...when }): DemoBill => ({
      payee,
      amount,
      category,
      date:
        'day' in when
          ? next(when.day)
          : monthUtils.addDays(today, when.daysAhead),
      monthly: 'day' in when,
    })),
    payInFour,
    ...demoHoldings(plan, worth),
  };
}

/** The settings that make an account follow the demo's made-up prices. */
function investmentPrefs(
  { holdings, cash, currency, rates }: ReturnType<typeof demoBudget>,
  accountId: string,
): Record<string, string> {
  const now = Date.now();
  const today = monthUtils.currentDay();
  const prices: SavedPrices = {};
  const held: Holdings = {
    holdings: holdings.map(holding => {
      const { name, ticker, quantity, price, today: moved = 0 } = holding;
      if (ticker) {
        const latest = price * (1 + moved / 100);
        prices[exampleTicker(ticker)] = {
          price: Number(latest.toFixed(priceDigits(latest))),
          previous: price,
          currency: holding.currency,
          time: now,
          checked: now,
        };
      }
      return {
        id: uuidv4(),
        name,
        symbol: ticker ? exampleTicker(ticker) : null,
        exchange: '',
        quantity,
        currency: holding.currency,
        price: ticker ? null : price,
      };
    }),
    cash: { amount: cash, currency },
  };
  const prefs: Record<string, string> = {
    [`${HOLDINGS_PREF}${accountId}`]: JSON.stringify(held),
    [PRICES_PREF]: JSON.stringify(prices),
  };
  for (const [code, rate] of Object.entries(rates)) {
    if (holdings.some(holding => holding.currency === code)) {
      prefs[`${FX_RATES_PREF}${code}`] = serializeFxTable({
        base: currency,
        fetched: today,
        rates: { [today]: rate },
      });
    }
  }
  return prefs;
}

/** Fills a new, empty budget file with the demo. */
export async function fillDemoBudget(
  prefs: Partial<SyncedPrefs> = {},
  country: GwCountry | null = null,
) {
  const demo = demoBudget(monthUtils.currentDay(), country);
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
        for (const key of ['current', 'savings', 'investments'] as const) {
          accountIds[key] = await db.insertAccount({
            name: demo.accounts[key],
            offbudget: key === 'investments' ? 1 : 0,
          });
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
            id:
              payment.payee === MARKET_CHANGE
                ? marketChangeId(accountIds.investments, payment.date)
                : uuidv4(),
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
          defaultCurrencyCode: demo.currency,
          currencySymbolPosition: 'before',
          hideFraction: String(demo.hidesCents),
          [`guapwise-account-type-${accountIds.savings}`]: 'savings',
          ...investmentPrefs(demo, accountIds.investments),
        };
        for (const group of demo.groups) {
          for (const category of group.categories) {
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
        await applyMarketChanges();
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
