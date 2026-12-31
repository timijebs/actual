// What a shared server keeps about someone, and how all of it goes away.
import fs from 'node:fs/promises';
import { join } from 'node:path';

import { getAccountDb } from '#account-db';
import { FilesService } from '#app-sync/services/files-service';
import type { File } from '#app-sync/services/files-service';
import { config } from '#load-config';
import { getPathForGroupFile, getPathForUserFile } from '#util/paths';

/** Every file on the disk that belongs to a budget. */
export function budgetPaths(file: Pick<File, 'id' | 'groupId'>): string[] {
  const paths = [getPathForUserFile(file.id)];
  if (file.groupId) {
    const messages = getPathForGroupFile(file.groupId);
    paths.push(messages, `${messages}-wal`, `${messages}-shm`);
  }
  return paths;
}

export function budgetsOf(userId: string): File[] {
  const files = new FilesService(getAccountDb());
  return files
    .find({ userId, limit: 10_000 })
    .filter(file => file.owner === userId);
}

/** Deletes a budget for good. It stays on the devices that have it. */
export async function removeBudget(file: File) {
  // First out of the list, so that no device can open what is half gone
  getAccountDb().mutate('DELETE FROM files WHERE id = ?', [file.id]);
  for (const path of budgetPaths(file)) {
    await fs.rm(path, { force: true });
  }
}

function deletedAccountsPath() {
  return join(config.get('serverFiles'), 'deleted-accounts.txt');
}

/**
 * At every start, so at least once a night (the nightly copy stops the server
 * for a moment). Sign-in codes go after a day, and with them the addresses of
 * people who never finished signing in. And when an older copy was put back,
 * accounts deleted since then are deleted again.
 */
export async function tidyUp() {
  getAccountDb().mutate(
    'DELETE FROM guapwise_sign_in_codes WHERE created_at < ?',
    [Math.floor(Date.now() / 1000) - 24 * 60 * 60],
  );
  let list: string;
  try {
    list = await fs.readFile(deletedAccountsPath(), 'utf8');
  } catch {
    return;
  }
  const deleted = new Set(list.split('\n'));
  const users = getAccountDb().all('SELECT id FROM users') as { id: string }[];
  for (const { id } of users) {
    if (deleted.has(id)) await removeAccount(id);
  }
}

/** Deletes someone's account: budgets, sign-ins, codes, address. */
export async function removeAccount(userId: string) {
  const db = getAccountDb();
  // Kept beside the data, so that putting back an older copy of it does not
  // bring this account back. The id says nothing about who it was.
  await fs.appendFile(deletedAccountsPath(), `${userId}\n`);
  const user: { user_name: string } | null = db.first(
    'SELECT user_name FROM users WHERE id = ?',
    [userId],
  );
  // Nothing can be added any more while the budgets are going
  db.mutate('DELETE FROM sessions WHERE user_id = ?', [userId]);
  for (const file of budgetsOf(userId)) {
    await removeBudget(file);
  }
  db.transaction(() => {
    db.mutate('DELETE FROM user_access WHERE user_id = ?', [userId]);
    db.mutate('DELETE FROM sessions WHERE user_id = ?', [userId]);
    db.mutate('DELETE FROM users WHERE id = ?', [userId]);
    if (user) {
      db.mutate('DELETE FROM guapwise_sign_in_codes WHERE email = ?', [
        user.user_name,
      ]);
    }
  });
}
