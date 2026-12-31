import * as db from '#server/db';
import * as sheet from '#server/sheet';
import { q } from '#shared/query';

import { askForTotal, waitForTotal } from './guapwise-first-totals';

beforeEach(async () => {
  await global.emptyDatabase()();
  await sheet.loadSpreadsheet(db);
  await db.insertAccount({ id: 'one', name: 'One' });
  await db.insertTransaction({
    id: 'a',
    account: 'one',
    date: '2026-12-28',
    amount: -500,
  });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});

afterEach(() => vi.useRealTimers());

const balance = {
  sheetName: '__global',
  name: 'balance-one',
  query: q('transactions')
    .filter({ account: 'one' })
    .calculate({ $sum: '$amount' })
    .serialize(),
};
const valueOf = (name: string) => sheet.get().getValue(`__global!${name}`);

describe('first totals of a budget', () => {
  it('wait until the screen has asked for everything', async () => {
    askForTotal(balance);
    await vi.advanceTimersByTimeAsync(800);
    // The screen is still busy
    void waitForTotal('budget202612!to-budget');
    await vi.advanceTimersByTimeAsync(800);
    expect(valueOf('balance-one')).toBe(null);

    const answer = waitForTotal('__global!balance-one').then(() =>
      valueOf('balance-one'),
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(await answer).toBe(-500);
  });

  it('do not wait for ever for a screen that keeps asking', async () => {
    askForTotal(balance);
    for (let i = 0; i < 10; i++) {
      await vi.advanceTimersByTimeAsync(500);
      void waitForTotal('budget202612!to-budget');
    }
    expect(valueOf('balance-one')).toBe(-500);
  });

  it('are worked out at once from then on', async () => {
    askForTotal(balance);
    await vi.advanceTimersByTimeAsync(1000);

    askForTotal({ ...balance, name: 'another' });
    await sheet.waitOnSpreadsheet();
    expect(valueOf('another')).toBe(-500);
  });
});

describe('asking for the same total again', () => {
  it('gives the known answer, and a new one after a change', async () => {
    const target = sheet.get();
    const ask = () =>
      target.createQuery(balance.sheetName, balance.name, balance.query);
    let runs = 0;
    target.addEventListener('change', ({ names }: { names: string[] }) => {
      runs += names.filter(name => name === '__global!balance-one').length;
    });

    ask();
    await sheet.waitOnSpreadsheet();
    ask();
    await sheet.waitOnSpreadsheet();
    expect(runs).toBe(1);

    await db.updateTransaction({ id: 'a', amount: -900 });
    await sheet.waitOnSpreadsheet();
    expect(valueOf('balance-one')).toBe(-900);
  });
});
