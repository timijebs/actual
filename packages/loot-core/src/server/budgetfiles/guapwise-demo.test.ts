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
import * as monthUtils from '#shared/months';
import { q } from '#shared/query';

import { demoBudget, LEFT_TO_PLACE } from './guapwise-demo';

const DAYS = Array.from({ length: 800 }, (_, i) =>
  monthUtils.addDays('2026-12-31', i),
);

describe('the demo, whatever day it is opened', () => {
  it('never overspends a category, nor an account', () => {
    for (const today of DAYS) {
      const { assigned, payments, payInFour } = demoBudget(today);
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

  it('has the past behind it and its bills ahead', () => {
    for (const today of DAYS) {
      const { payments, bills, payInFour } = demoBudget(today);
      expect(payments.every(payment => payment.date <= today)).toBe(true);
      expect(bills.every(bill => bill.date > today)).toBe(true);
      const latest = monthUtils.addDays(today, 31);
      expect(bills.every(bill => bill.date <= latest)).toBe(true);
      expect(payInFour.date < today).toBe(true);
    }
  });
});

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
      expect(sheet.getCellValue(month, 'to-budget')).toBe(LEFT_TO_PLACE);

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
      const plans = await runHandler(handlers['guapwise/pay-in-n-list']);
      expect(plans).toHaveLength(1);
      expect(plans[0]).toMatchObject({ paidCount: 1, leftAmount: 8700 });
    },
  );
});
