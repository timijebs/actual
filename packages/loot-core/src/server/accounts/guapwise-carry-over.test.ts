import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as fs from '#platform/server/fs';
import * as db from '#server/db';
import { handlers } from '#server/main';
import { runHandler } from '#server/mutators';
import * as prefs from '#server/prefs';

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'guapwise-carry-over-'));
  fs._setDocumentDir(folder);
});

afterEach(async () => {
  await runHandler(handlers['close-budget']);
  fs._setDocumentDir(null as unknown as string);
  rmSync(folder, { recursive: true });
});

/** A new budget with some accounts and a category; its id. */
async function makeBudget(name: string, accounts: string[]) {
  await runHandler(handlers['create-budget'], {
    budgetName: name,
    avoidUpload: true,
  });
  await db.insertCategoryGroup({ id: `${name}-group`, name: 'Fun things' });
  await db.insertCategory({
    id: `${name}-trips`,
    name: 'Trips',
    cat_group: `${name}-group`,
  });
  for (const account of accounts) {
    await db.insertAccount({ id: `${name}-${account}`, name: account });
  }
  return prefs.getPrefs().id!;
}

async function pref(id: string) {
  const row = await db.first<{ value: string }>(
    'SELECT value FROM preferences WHERE id = ?',
    [id],
  );
  return row?.value ?? null;
}

it('brings bank links and saved forecasts over to a new budget', async () => {
  const oldId = await makeBudget('old', ['Daily', 'Closed one']);
  await db.insert('banks', {
    id: 'old-bank',
    bank_id: 'eb-daily',
    name: 'Pretend Bank',
  });
  await db.update('accounts', {
    id: 'old-Daily',
    account_id: 'eb-daily',
    bank: 'old-bank',
    account_sync_source: 'enableBanking',
  });
  await db.insert('preferences', {
    id: 'guapwise-bank-link-old-Daily',
    value: '{"validUntil":"2027-03-01"}',
  });
  await db.insert('preferences', {
    id: 'guapwise-forecast-plan',
    value: JSON.stringify({
      id: 'plan',
      name: 'Summer',
      inflows: [{ accountId: 'old-Daily', scheduleId: 'old-schedule' }],
      budgets: [
        { category: 'old-trips', month: '2017-02', amount: 5000 },
        { category: 'was-deleted', month: '2017-02', amount: 1 },
      ],
      transactions: [
        { accountId: 'old-Daily', category: 'old-trips' },
        { accountId: 'old-Closed one', category: null },
      ],
    }),
  });

  const newId = await makeBudget('new', ['daily ', 'Savings']);
  expect(newId).not.toBe(oldId);
  const sources = await runHandler(handlers['guapwise/carry-over-sources']);
  expect(sources).toEqual([
    {
      id: oldId,
      name: 'old',
      forecasts: 1,
      links: [
        {
          id: 'old-Daily',
          name: 'Daily',
          institution: 'Pretend Bank',
          matchId: 'new-daily ',
        },
      ],
    },
  ]);

  const result = await runHandler(handlers['guapwise/carry-over-apply'], {
    budgetId: oldId,
    accounts: { 'old-Daily': 'new-daily ' },
  });
  expect(result).toEqual({ linked: ['new-daily '], forecasts: 1 });

  const account = await db.first<{ account_id: string; source: string }>(
    `SELECT account_id, account_sync_source AS source FROM accounts
     WHERE id = 'new-daily '`,
  );
  expect(account).toEqual({ account_id: 'eb-daily', source: 'enableBanking' });
  expect(await pref('guapwise-bank-link-new-daily ')).toBe(
    '{"validUntil":"2027-03-01"}',
  );
  // The forecast names the accounts and categories of this budget, and
  // leaves out what this budget does not have
  expect(JSON.parse((await pref('guapwise-forecast-plan'))!)).toMatchObject({
    name: 'Summer',
    inflows: [{ accountId: 'new-daily ', scheduleId: null }],
    budgets: [{ category: 'new-trips', month: '2017-02', amount: 5000 }],
    transactions: [{ accountId: 'new-daily ', category: 'new-trips' }],
  });
});
