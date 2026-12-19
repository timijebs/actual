import * as db from '#server/db';

import { setAccountCurrency } from './guapwise-currency';

beforeEach(global.emptyDatabase());

async function prepare() {
  await db.insert('preferences', { id: 'defaultCurrencyCode', value: 'EUR' });
  await db.insert('preferences', {
    id: 'guapwise-fx-NGN',
    value: JSON.stringify({
      base: 'EUR',
      fetched: '2026-12-19',
      rates: { '2026-01-05': 1000, '2026-06-01': 1500 },
    }),
  });
  await db.insertAccount({ id: 'bamboo', name: 'Bamboo', offbudget: 1 });
  await db.insertTransaction({
    account: 'bamboo',
    amount: 10000,
    date: '2026-02-01',
  });
  await db.insertTransaction({
    account: 'bamboo',
    amount: -2000,
    date: '2026-07-01',
  });
}

async function amounts() {
  const rows = await db.all<{ amount: number }>(
    'SELECT amount FROM transactions WHERE acct = ? ORDER BY date',
    ['bamboo'],
  );
  return rows.map(row => row.amount);
}

async function setting() {
  const row = await db.first<{ value: string }>(
    'SELECT value FROM preferences WHERE id = ?',
    ['guapwise-account-currency-bamboo'],
  );
  return row?.value ?? null;
}

describe('GuapWise account currency', () => {
  test('turns past euro amounts into naira at each day\'s rate', async () => {
    await prepare();
    const result = await setAccountCurrency({
      accountId: 'bamboo',
      value: JSON.stringify({ code: 'NGN', rate: null }),
      convert: true,
    });
    expect(result).toEqual({ converted: 2 });
    expect(await amounts()).toEqual([10000000, -3000000]);
    expect(await setting()).toBe('{"code":"NGN","rate":null}');
  });

  test('keeps amounts as they are when asked', async () => {
    await prepare();
    await setAccountCurrency({
      accountId: 'bamboo',
      value: JSON.stringify({ code: 'NGN', rate: 1200 }),
      convert: false,
    });
    expect(await amounts()).toEqual([10000, -2000]);
  });

  test('turns naira back into euros with the typed rate', async () => {
    await prepare();
    await db.insert('preferences', {
      id: 'guapwise-account-currency-bamboo',
      value: JSON.stringify({ code: 'NGN', rate: 2000 }),
    });
    await setAccountCurrency({ accountId: 'bamboo', value: '', convert: true });
    expect(await amounts()).toEqual([5, -1]);
    expect(await setting()).toBe('');
  });

  test('changes nothing when no rate is known', async () => {
    await prepare();
    const result = await setAccountCurrency({
      accountId: 'bamboo',
      value: JSON.stringify({ code: 'USD', rate: null }),
      convert: true,
    });
    expect(result).toEqual({ error: 'no-rate' });
    expect(await amounts()).toEqual([10000, -2000]);
    expect(await setting()).toBeNull();
  });
});
