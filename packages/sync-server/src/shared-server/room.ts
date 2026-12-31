// How much room one account can take on a shared server, so that nobody can
// fill the disk for everybody else.
import fs from 'node:fs/promises';

import type { File } from '#app-sync/services/files-service';
import { config } from '#load-config';

import { budgetPaths, budgetsOf } from './user-data';

const MAX_BUDGETS = 20;

async function sizeOf(path: string) {
  try {
    return (await fs.stat(path)).size;
  } catch {
    return 0;
  }
}

/** Whether something of this size still fits; null when it does. */
export async function roomProblem(
  userId: string,
  bytes: number,
  {
    replaces = null,
    isNewBudget = false,
  }: { replaces?: File | null; isNewBudget?: boolean } = {},
): Promise<'too-many-budgets' | 'storage-full' | null> {
  const budgets = budgetsOf(userId);
  if (isNewBudget && budgets.length >= MAX_BUDGETS) {
    return 'too-many-budgets';
  }
  let used = bytes;
  for (const path of budgets.flatMap(budgetPaths)) {
    used += await sizeOf(path);
  }
  if (replaces) {
    used -= await sizeOf(budgetPaths(replaces)[0]);
  }
  return used > config.get('shared.storageMB') * 1024 * 1024
    ? 'storage-full'
    : null;
}
