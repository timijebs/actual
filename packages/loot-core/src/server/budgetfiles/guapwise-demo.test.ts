import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import MockDate from 'mockdate';

import * as fs from '#platform/server/fs';
import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { handlers } from '#server/main';
import { runHandler } from '#server/mutators';
import * as sheet from '#server/sheet';
import { marketChangeId } from '#shared/guapwise-holdings';
import { evaluateTarget } from '#shared/guapwise-targets';
import * as monthUtils from '#shared/months';
import { q } from '#shared/query';

import { demoBudget } from './guapwise-demo';

const DAYS = Array.from({ length: 800 }, (_, i) =>
  monthUtils.addDays('2026-12-31', i),
);

describe.each([
  { name: 'in euros', country: null },
  { name: 'in naira', country: 'NG' as const },
])('the demo $name, whatever day it is opened', ({ country }) => {
  it('never overspends a category, nor an account', () => {
    for (const today of DAYS) {
      const { assigned, payments, payInFour } = demoBudget(today, country);
      const spent = [
        ...payments,
        // Paid in four: the first of the four payments
        {
          account: 'current',
          category: payInFour.category,
          date: payInFour.date,
          amount: -payInFour.total / payInFour.count,
        },
      ];
      const available = new Map<string, number>();
      for (const { month, amounts } of assigned) {
        for (const { name, amount } of amounts) {
          const activity = spent
            .filter(p => p.category === name && p.date.startsWith(month))
            .reduce((sum, p) => sum + p.amount, 0);
          const left = (available.get(name) ?? 0) + amount + activity;
          expect(left, `${name} in ${month}, on ${today}`).toBeGreaterThan(-1);
          available.set(name, left);
        }
      }
      for (const account of ['current', 'savings', 'investments']) {
        const balance = spent
          .filter(p => p.account === account)
          .reduce((sum, p) => sum + p.amount, 0);
        expect(balance, `${account} on ${today}`).toBeGreaterThan(0);
      }
    }
  });

  it('puts aside something for a rainy day every month', () => {
    for (const today of DAYS) {
      for (const { month, amounts } of demoBudget(today, country).assigned) {
        const rest = amounts.find(({ name }) => name === '🛟 Rainy days');
        expect(rest?.amount, `${month}, on ${today}`).toBeGreaterThan(0);
      }
    }
  });

  it('has investments worth what their account says', () => {
    for (const today of DAYS) {
      const { payments, holdings, cash, rates } = demoBudget(today, country);
      const worth = payments
        .filter(({ account }) => account === 'investments')
        .reduce((sum, { amount }) => sum + amount, 0);
      const invested = holdings.reduce(
        (sum, { quantity, price, currency }) =>
          sum +
          Math.round(
            (quantity * price * 100) / (currency === 'USD' ? rates.USD : 1),
          ),
        0,
      );
      expect(invested + cash, today).toBe(worth);
      expect(cash, today).toBeGreaterThan(0);
      expect(cash, today).toBeLessThan(worth * 0.05);
      expect(holdings.every(({ price }) => price > 0)).toBe(true);
    }
  });

  it('has the past behind it and its bills ahead', () => {
    for (const today of DAYS) {
      const { payments, bills, payInFour } = demoBudget(today, country);
      expect(payments.every(payment => payment.date <= today)).toBe(true);
      expect(bills.every(bill => bill.date > today)).toBe(true);
      const latest = monthUtils.addDays(today, 31);
      expect(bills.every(bill => bill.date <= latest)).toBe(true);
      expect(payInFour.date < today).toBe(true);
    }
  });
});

/** Which categories still ask for money this month. */
async function targetNeeds() {
  const month = monthUtils.currentMonth();
  const sheetName = monthUtils.sheetForMonth(month);
  const prefs = await runHandler(handlers['preferences/get']);
  const categories = (await db.getCategories()).filter(c => !c.is_income);
  const needs: Array<[string, number]> = [];
  for (const { id, name } of categories) {
    const cell = (key: string) =>
      Number(sheet.getCellValue(sheetName, `${key}-${id}`));
    const target = prefs[`guapwise-target-${id}`];
    const balance = cell('leftover');
    const budgeted = cell('budget');
    const need = target
      ? evaluateTarget(JSON.parse(target), {
          month,
          currentMonth: month,
          budgeted,
          carried: balance - budgeted - cell('sum-amount'),
          balance,
        }).need
      : 0;
    if (need > 0) {
      needs.push([name, need]);
    }
  }
  return { categories, needs };
}

describe('the demo budget', () => {
  let folder: string;
  const dataDir = process.env.ACTUAL_DATA_DIR;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'guapwise-demo-'));
    process.env.ACTUAL_DATA_DIR = folder;
    fs._setDocumentDir(folder);
  });
  afterEach(async () => {
    await runHandler(handlers['close-budget']);
    fs._setDocumentDir(null as unknown as string);
    process.env.ACTUAL_DATA_DIR = dataDir;
    rmSync(folder, { recursive: true });
    MockDate.reset();
  });

  it.each(['2027-01-01', '2027-02-28', '2027-03-31'])(
    'opens on %s with €37.07 left to place',
    async today => {
      MockDate.set(`${today}T12:00:00`);
      await runHandler(handlers['create-demo-budget'], {
        formats: { dateFormat: 'dd/MM/yyyy' },
      });
      const month = monthUtils.sheetForMonth(monthUtils.currentMonth());
      expect(sheet.getCellValue(month, 'to-budget')).toBe(3707);

      const categories = (await db.getCategories()).filter(c => !c.is_income);
      expect(categories).toHaveLength(13);
      for (const { id, name } of categories) {
        expect(
          Number(sheet.getCellValue(month, `leftover-${id}`)),
          name,
        ).toBeGreaterThanOrEqual(0);
      }
      const accounts = await db.getAccounts();
      expect(accounts.map(account => account.name).sort()).toEqual([
        'Current account',
        'Investments',
        'Pay later',
        'Savings',
      ]);
      // Every bill can be found by its payee and its amount
      const { data: bills } = await aqlQuery(
        q('schedules').select(['_payee', '_amount']).serialize(),
      );
      expect(bills).toHaveLength(9);
      for (const bill of bills) {
        expect(bill._amount).not.toBeNull();
      }
      // The investments followed their prices as soon as the demo was there
      const investments = accounts.find(({ name }) => name === 'Investments');
      const change = await db.first<{ amount: number }>(
        'SELECT amount FROM transactions WHERE id = ?',
        [marketChangeId(investments?.id ?? '', monthUtils.currentDay())],
      );
      expect(change?.amount).toBeGreaterThan(0);
      // Refreshing moves them on, without asking any server
      expect(
        await runHandler(handlers['guapwise/market-refresh'], { minAgeMs: 0 }),
      ).toEqual({ status: 'ok' });
      const plans = await runHandler(handlers['guapwise/pay-in-n-list']);
      expect(plans).toHaveLength(1);
      expect(plans[0]).toMatchObject({ paidCount: 1, leftAmount: 8700 });
    },
  );

  it('opens in Nigeria with naira, Nigerian categories and one of them short', async () => {
    MockDate.set('2027-01-14T12:00:00');
    await runHandler(handlers['create-demo-budget'], { country: 'NG' });
    const prefs = await runHandler(handlers['preferences/get']);
    expect(prefs).toMatchObject({
      defaultCurrencyCode: 'NGN',
      currencySymbolPosition: 'before',
    });
    const month = monthUtils.sheetForMonth(monthUtils.currentMonth());
    expect(sheet.getCellValue(month, 'to-budget')).toBe(1250000);

    const { categories, needs } = await targetNeeds();
    expect(categories).toHaveLength(15);
    // The yearly rent is on course: this month's part is in
    expect(needs).toEqual([['🎊 Parties and aso ebi', 500000]]);
  });
});
