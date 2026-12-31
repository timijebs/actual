// Two devices with the same budget and one (pretend) server between them,
// for tests: a laptop and a phone that can each go offline and catch up.
import { tmpdir } from 'node:os';

import { getClock, makeClientId, serializeClock } from '@actual-app/crdt';

import * as sqlite from '#platform/server/sqlite';
import type { Database } from '#platform/server/sqlite';
import * as budget from '#server/budget/base';
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import * as prefs from '#server/prefs';
import * as sheet from '#server/sheet';
import { fullSync, setSyncingMode } from '#server/sync';
import { listen } from '#server/transactions/guapwise-half-transfers';
import { loadRules } from '#server/transactions/transaction-rules';
import { clearUndo } from '#server/undo';
import type { MetadataPrefs } from '#types/prefs';

import * as mockSyncServer from './mockSyncServer';

// The clock of the tests, put there by `src/mocks/setup.ts`
const clock = globalThis as unknown as {
  stepForwardInTime: (time?: number) => void;
  resetTime: () => void;
};

type Device = { database: Database; prefs: MetadataPrefs };

let devices: Device[] = [];
let current = 0;

async function open(index: number) {
  current = index;
  const device = devices[index];
  await sheet.waitOnSpreadsheet();
  sheet.unloadSpreadsheet();
  db.setDatabase(device.database);
  await db.loadClock();
  prefs.restorePrefs(device.prefs);
  await loadMappings();
  await loadRules();
  await sheet.loadSpreadsheet(db);
  await budget.createAllBudgets();
  await sheet.waitOnSpreadsheet();
  clearUndo();
}

/** The open test budget becomes the laptop's, and the phone gets a copy. */
export async function startTwoDevices() {
  mockSyncServer.reset();
  // The usual 1970 of the tests is too early for the check that tells two
  // devices what they still miss
  clock.stepForwardInTime(Date.parse('2017-01-01T10:00:00Z'));
  // Desktop's sqlite exports a database through a file
  process.env.ACTUAL_DATA_DIR ??= tmpdir();
  const laptop = db.getDatabase()!;
  const copy = await sqlite.exportDatabase(laptop);
  const phone = await sqlite.openDatabase(copy);
  const since = getClock().timestamp.toString();
  devices = [laptop, phone].map(database => ({
    database,
    prefs: {
      id: 'test',
      groupId: 'group',
      cloudFileId: 'file',
      lastSyncedTimestamp: since,
    },
  }));
  // A copy is another device: it signs its changes with its own name
  db.setDatabase(phone);
  await db.loadClock();
  getClock().timestamp.setNode(makeClientId());
  db.runQuery(
    'INSERT OR REPLACE INTO messages_clock (id, clock) VALUES (1, ?)',
    [serializeClock(getClock())],
  );
  db.setDatabase(laptop);
  setSyncingMode('offline');
  listen();
  await open(0);
}

export function stopTwoDevices() {
  setSyncingMode('disabled');
  prefs.unloadPrefs();
  clock.resetTime();
  devices = [];
}

/** Does something on one device, which stays offline. */
export async function on<T>(
  device: 'laptop' | 'phone',
  work: () => Promise<T>,
): Promise<T> {
  const index = device === 'laptop' ? 0 : 1;
  if (index !== current) await open(index);
  // A moment later than whatever happened before, on either device
  clock.stepForwardInTime();
  const result = await work();
  await sheet.waitOnSpreadsheet();
  return result;
}

/** One device goes online for a moment. */
export async function sync(device: 'laptop' | 'phone') {
  await on(device, async () => {
    setSyncingMode('enabled');
    try {
      const result = await fullSync();
      if ('error' in result) throw new Error(result.error.message);
    } finally {
      setSyncingMode('offline');
    }
  });
}

/** Both go online until each has everything the other did. */
export async function syncBoth() {
  for (const device of ['laptop', 'phone', 'laptop', 'phone'] as const) {
    await sync(device);
  }
}
