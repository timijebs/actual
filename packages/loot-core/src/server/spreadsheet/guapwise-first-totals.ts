import { logger } from '#platform/server/log';
import * as sheet from '#server/sheet';
import type { QueryState } from '#shared/query';

import { resolveName } from './util';

/**
 * The first totals of a budget that has just been opened (account balances
 * in the sidebar, the uncategorized count) read every transaction from disk,
 * which takes seconds with years of data. The screen itself needs far less, so
 * those first totals wait until the screen has asked for nothing for a moment,
 * and then run one by one, letting whatever the screen asks for go in between.
 */
const QUIET_MS = 900;
const LONGEST_WAIT_MS = 4000;

type Sheet = ReturnType<typeof sheet.get>;
type Total = { sheetName: string; name: string; query: QueryState };

type Waiting = {
  totals: Map<string, Total>;
  startedAt: number;
  timer?: ReturnType<typeof setTimeout>;
  isRunning: boolean;
  /** Called when every total here has its answer. */
  onDone: Array<() => void>;
};

const waitingBySheet = new WeakMap<Sheet, Waiting>();
const readySheets = new WeakSet<Sheet>();

function isSheetOpen(target: Sheet) {
  return sheet.get() === target;
}

export function askForTotal(total: Total) {
  const target = sheet.get();
  if (readySheets.has(target)) {
    target.createQuery(total.sheetName, total.name, total.query);
    return;
  }

  let waiting = waitingBySheet.get(target);
  if (!waiting) {
    waiting = {
      totals: new Map(),
      startedAt: Date.now(),
      isRunning: false,
      onDone: [],
    };
    waitingBySheet.set(target, waiting);
  }
  waiting.totals.set(resolveName(total.sheetName, total.name), total);
  schedule(target, waiting);
}

/** Waits for a total that was asked for but not worked out yet. */
export async function waitForTotal(name: string) {
  const target = sheet.get();
  const waiting = waitingBySheet.get(target);
  if (!waiting) {
    return;
  }
  // The screen is still filling itself in: the totals wait a little longer
  schedule(target, waiting);
  if (waiting.totals.has(name)) {
    await new Promise<void>(resolve => waiting.onDone.push(resolve));
  }
}

function schedule(target: Sheet, waiting: Waiting) {
  if (waiting.isRunning) {
    return;
  }
  clearTimeout(waiting.timer);
  const left = waiting.startedAt + LONGEST_WAIT_MS - Date.now();
  waiting.timer = setTimeout(
    () => void run(target, waiting),
    Math.max(0, Math.min(QUIET_MS, left)),
  );
}

async function run(target: Sheet, waiting: Waiting) {
  waiting.isRunning = true;
  // Totals asked for meanwhile join the end of the map and are picked up too
  for (const { sheetName, name, query } of waiting.totals.values()) {
    if (!isSheetOpen(target)) {
      break;
    }
    try {
      target.createQuery(sheetName, name, query);
    } catch (error) {
      logger.error(`Could not work out ${name}`, error);
    }
    // The database answers within the same turn; the next one goes to
    // whatever the screen has asked for meanwhile
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  readySheets.add(target);
  waitingBySheet.delete(target);
  waiting.onDone.forEach(resolve => resolve());
}
