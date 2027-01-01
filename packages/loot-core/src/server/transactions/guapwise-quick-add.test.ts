import * as db from '#server/db';

import { app } from './app';

beforeEach(global.emptyDatabase());

describe('guapwise/quick-add', () => {
  let toNaira: string;

  beforeEach(async () => {
    await db.insertAccount({ id: 'euros', name: 'Euros' });
    await db.insertAccount({ id: 'naira', name: 'Naira' });
    await db.insertPayee({ name: '', transfer_acct: 'euros' });
    toNaira = await db.insertPayee({ name: '', transfer_acct: 'naira' });
    for (const [id, value] of [
      ['defaultCurrencyCode', 'EUR'],
      ['guapwise-account-currency-naira', '{"code":"NGN","rate":null}'],
      [
        'guapwise-fx-NGN',
        JSON.stringify({
          base: 'EUR',
          fetched: '2017-01-10',
          rates: { '2017-01-01': 1500 },
        }),
      ],
    ]) {
      await db.insert('preferences', { id, value });
    }
  });

  const send = async (arrived?: number) => {
    await app.handlers['guapwise/quick-add']({
      transaction: {
        id: 'sent',
        account: 'euros',
        amount: -10000,
        payee: toNaira,
        date: '2017-01-03',
      },
      arrived,
    });
    const sent = await db.getTransaction('sent');
    return { sent, other: await db.getTransaction(sent.transfer_id) };
  };

  it('uses the rate of the day when nothing else was typed', async () => {
    const { other } = await send();
    expect(other).toMatchObject({ account: 'naira', amount: 15000000 });
  });

  it('keeps both amounts when what arrived was typed', async () => {
    const { sent, other } = await send(14650000);
    expect(other.amount).toBe(14650000);
    expect(sent.amount).toBe(-10000);
  });
});
