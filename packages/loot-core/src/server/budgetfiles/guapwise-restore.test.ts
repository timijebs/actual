import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import MockDate from 'mockdate';

import * as fs from '#platform/server/fs';
import * as db from '#server/db';
import { handlers } from '#server/main';
import { runHandler } from '#server/mutators';
import * as prefs from '#server/prefs';
import * as sheet from '#server/sheet';
import type { TransactionEntity } from '#types/models';

// A copy is only worth something if the budget that comes back is the one
// that was saved: every row of every table, and every number on screen.

let folder: string;
const dataDir = process.env.ACTUAL_DATA_DIR;

beforeEach(() => {
  MockDate.set('2017-01-01T12:00:00');
  folder = mkdtempSync(join(tmpdir(), 'guapwise-restore-'));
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

/** Every row there is, deleted ones too, and every number worked out. */
async function everything() {
  await sheet.waitOnSpreadsheet();
  const tables = await db.all<{ name: string }>(
    `SELECT name FROM sqlite_master WHERE type = 'table'
       AND name NOT IN ('kvcache', 'kvcache_key', 'messages_clock')
     ORDER BY name`,
  );
  const rows: Record<string, unknown[]> = {};
  for (const { name } of tables) {
    const all = await db.all(`SELECT * FROM "${name}"`);
    rows[name] = all.map(row => JSON.stringify(row)).sort();
  }
  const cells = Object.fromEntries(
    [...sheet.get().getNodes()].map(([name, node]) => [name, node.value]),
  );
  return { rows, cells };
}

async function saveCopy() {
  const copy = await runHandler(handlers['export-budget']);
  if (!('data' in copy) || !copy.data) throw new Error('No copy made');
  return copy.data;
}

async function restore(copy: Buffer) {
  const buffer = new Uint8Array(copy).buffer;
  const result = await runHandler(handlers['import-budget'], {
    type: 'actual',
    filename: 'GuapWise-Home-2027-01-05.zip',
    buffer,
  });
  expect(result.error).toBeUndefined();
  return result.id;
}

async function openBusyBudget() {
  await runHandler(handlers['create-demo-budget']);
  const accounts = await db.getAccounts();
  const bank = accounts.find(account => !account.offbudget)!;
  const outside = accounts.find(account => account.offbudget)!;
  const category = (await db.getCategories()).find(each => !each.is_income)!;
  const pay = (transaction: Partial<TransactionEntity> & { id: string }) =>
    runHandler(handlers['transactions-batch-update'], {
      added: [
        {
          account: bank.id,
          category: category.id,
          date: '2017-01-01',
          amount: -1000,
          ...transaction,
        },
      ],
    });
  await pay({ id: 'dinner', amount: -12000, notes: 'dîner 🍝 "à 4"' });
  await pay({ id: 'back', amount: 9000 });
  await pay({ id: 'gone' });
  await runHandler(handlers['transaction-delete'], { id: 'gone' });
  const { owedId } = await runHandler(handlers['guapwise/split-off-owed'], {
    transactionId: 'dinner',
    owed: 9000,
    who: 'Léa',
  });
  await runHandler(handlers['guapwise/refund-link'], {
    purchaseId: owedId,
    refundId: 'back',
  });
  await runHandler(handlers['guapwise/holdings-save'], {
    accountId: outside.id,
    value: JSON.stringify({
      holdings: [],
      cash: { amount: 123456, currency: 'EUR' },
    }),
  });
  await runHandler(handlers['guapwise/market-refresh'], {});
  await runHandler(handlers['notes-save'], { id: category.id, note: 'Où? ✅' });
  await runHandler(handlers['budget/budget-amount'], {
    category: category.id,
    month: '2017-01',
    amount: 4321,
  });
}

describe('restoring a copy', () => {
  it('brings back exactly the budget that was saved', async () => {
    await openBusyBudget();
    const saved = await everything();
    expect(saved.rows.transactions.length).toBeGreaterThan(100);
    expect(Object.keys(saved.cells).length).toBeGreaterThan(100);
    const copy = await saveCopy();
    const oldId = prefs.getPrefs().id as string;

    // What happens afterwards is not in the copy, and restoring leaves the
    // budget it came from alone
    await runHandler(handlers['transaction-delete'], { id: 'back' });
    const later = await everything();

    const id = await restore(copy);
    expect(id).not.toBe(oldId);
    expect(await everything()).toEqual(saved);

    await runHandler(handlers['close-budget']);
    await runHandler(handlers['load-budget'], { id: oldId });
    expect(await everything()).toEqual(later);
  }, 60000);

  it('can be restored, changed, and saved again', async () => {
    await openBusyBudget();
    await restore(await saveCopy());
    await runHandler(handlers['transaction-update'], {
      id: 'back',
      amount: 5000,
    } as TransactionEntity);
    const changed = await everything();
    const id = prefs.getPrefs().id as string;
    const second = await saveCopy();

    await runHandler(handlers['close-budget']);
    await runHandler(handlers['load-budget'], { id });
    expect(await everything()).toEqual(changed);
    await restore(second);
    expect(await everything()).toEqual(changed);
  }, 60000);
});
