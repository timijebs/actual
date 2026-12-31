// GuapWise: putting this device's budgets on the server that everybody
// shares, and taking them off it again. Nothing here runs unless the person
// signs in, and signing out never leaves them without their budget.
import * as asyncStorage from '#platform/server/asyncStorage';
import * as connection from '#platform/server/connection';
import * as fs from '#platform/server/fs';
import { logger } from '#platform/server/log';
import { createApp } from '#server/app';
import {
  closeBudget,
  deleteBudget,
  DEMO_BUDGET_ID,
  getBudgets,
  loadBudget,
  syncBudget,
} from '#server/budgetfiles/app';
import * as cloudStorage from '#server/cloud-storage';
import * as db from '#server/db';
import * as encryption from '#server/encryption';
import { PostError } from '#server/errors';
import { isForecastActive } from '#server/forecast/guapwise-forecast';
import { runMutator } from '#server/mutators';
import { post } from '#server/post';
import * as prefs from '#server/prefs';
import { getServer, isSharedServer, setServer } from '#server/server-config';
import { fullSync, setSyncingMode } from '#server/sync';
import { syncProblem } from '#shared/guapwise-shared-sync';
import type { SyncProblem } from '#shared/guapwise-shared-sync';

type Problem = { problem: SyncProblem };
type Outcome = Problem | { problem?: undefined };

/** A budget that is on all of the person's devices. */
export type SharedBudget = { cloudFileId: string; name: string };

export type SharedSyncHandlers = {
  'guapwise/sync-is-shared': typeof isShared;
  'guapwise/sync-send-code': typeof sendCode;
  'guapwise/sync-sign-in': typeof signIn;
  'guapwise/sync-share-budget': typeof shareBudget;
  'guapwise/sync-stop': typeof stopSyncing;
  'guapwise/sync-remove-from-device': typeof removeFromDevice;
  'guapwise/sync-delete-account': typeof deleteAccount;
};

export const app = createApp<SharedSyncHandlers>();
app.method('guapwise/sync-is-shared', isShared);
app.method('guapwise/sync-send-code', sendCode);
app.method('guapwise/sync-sign-in', signIn);
app.method('guapwise/sync-share-budget', shareBudget);
app.method('guapwise/sync-stop', stopSyncing);
app.method('guapwise/sync-remove-from-device', removeFromDevice);
app.method('guapwise/sync-delete-account', deleteAccount);

function problemOf(error: unknown): Problem {
  if (error instanceof PostError) {
    return { problem: syncProblem(error.reason) };
  }
  if (error && typeof error === 'object' && 'reason' in error) {
    return { problem: syncProblem(error.reason) };
  }
  logger.log('Shared sync failed', error);
  return { problem: 'failed' };
}

async function isShared() {
  return isSharedServer();
}

async function sendCode({
  url,
  email,
}: {
  url: string;
  email: string;
}): Promise<{ ticket: string } | Problem> {
  const server = getServer(url);
  if (!server) return { problem: 'failed' };
  try {
    return await post(server.SIGNUP_SERVER + '/email-code', { email });
  } catch (error) {
    return problemOf(error);
  }
}

async function signIn({
  url,
  ticket,
  code,
  invite,
}: {
  url: string;
  ticket: string;
  code: string;
  invite?: string;
}): Promise<{ budgets: SharedBudget[] } | Problem> {
  if (isForecastActive()) return { problem: 'forecast' };
  const server = getServer(url);
  if (!server) return { problem: 'failed' };
  let token: string;
  try {
    ({ token } = await post(server.SIGNUP_SERVER + '/login', {
      ticket,
      code,
      invite,
    }));
  } catch (error) {
    return problemOf(error);
  }

  const before = {
    url: getServer()?.BASE_SERVER ?? null,
    shared: isSharedServer(),
  };
  await asyncStorage.setItem('server-url', url);
  await asyncStorage.setItem('did-bootstrap', true);
  await asyncStorage.setItem('user-token', token);
  await asyncStorage.setItem('is-shared-server', true);
  setServer(url, { shared: true });

  const files = await cloudStorage.listRemoteFiles();
  if (!files) {
    // Half signed in is worse than not: everything as it was
    await asyncStorage.removeItem('user-token');
    if (before.url) await asyncStorage.setItem('server-url', before.url);
    else await asyncStorage.removeItem('server-url');
    await asyncStorage.setItem('is-shared-server', before.shared);
    setServer(before.url, { shared: before.shared });
    return { problem: 'offline' };
  }
  const live = files.filter(file => !file.deleted);

  // A budget that this account does not have is only on this device: it was
  // deleted elsewhere, or belongs to someone who used this device before
  const known = new Set(live.map(file => file.fileId));
  await detachBudgets(cloudFileId => !known.has(cloudFileId));

  return {
    budgets: live.map(file => ({ cloudFileId: file.fileId, name: file.name })),
  };
}

const ONLY_WHEN_SHARED = [
  'cloudFileId',
  'groupId',
  'lastUploaded',
  'encryptKeyId',
  'lastSyncedTimestamp',
] as const;

/**
 * Makes budgets on this device ordinary local ones. Without a server the app
 * keeps no list of changes to send, so a budget that still pointed at its
 * shared copy would drift away from it unnoticed.
 */
async function detachBudgets(
  shouldDetach: (cloudFileId: string) => boolean = () => true,
) {
  const openId = prefs.getPrefs()?.id;
  for (const { id, cloudFileId } of await getBudgets()) {
    if (!id || !cloudFileId || !shouldDetach(cloudFileId)) continue;
    if (id === openId) {
      await prefs.savePrefs(
        Object.fromEntries(ONLY_WHEN_SHARED.map(key => [key, undefined])),
      );
      connection.send('prefs-updated');
      continue;
    }
    const path = fs.join(fs.getBudgetDir(id), 'metadata.json');
    const metadata = JSON.parse(await fs.readFile(path));
    for (const key of ONLY_WHEN_SHARED) delete metadata[key];
    await fs.writeFile(path, JSON.stringify(metadata));
  }
}

function freeName(name: string, taken: string[]): string {
  let free = name;
  for (let count = 2; taken.includes(free); count++) free = `${name} ${count}`;
  return free;
}

/** Puts the open budget on all of the person's devices. */
async function shareBudget(): Promise<Outcome> {
  if (isForecastActive()) return { problem: 'forecast' };
  const open = prefs.getPrefs();
  if (!open?.id || open.id === DEMO_BUDGET_ID || !getServer()) {
    return { problem: 'failed' };
  }

  const files = await cloudStorage.listRemoteFiles();
  if (!files) return { problem: 'offline' };
  const isThere = files.some(
    file => !file.deleted && file.fileId === open.cloudFileId,
  );

  if (!isThere) {
    await detachBudgets(cloudFileId => cloudFileId === open.cloudFileId);
    // The list of changes starts again here: what came before travels inside
    // the budget itself, and part of it may never have been listed
    await runMutator(async () => {
      db.execQuery('DELETE FROM messages_crdt; DELETE FROM messages_clock;');
      await db.loadClock();
    });
    setSyncingMode('enabled');
    // Two budgets started on two devices usually have the same name
    const names = files.filter(file => !file.deleted).map(file => file.name);
    const name = freeName(open.budgetName ?? '', names);
    if (name !== open.budgetName) await prefs.savePrefs({ budgetName: name });
    try {
      await cloudStorage.upload();
    } catch (error) {
      return problemOf(error);
    } finally {
      connection.send('prefs-updated');
    }
  }

  const { error } = await syncBudget();
  return error ? { problem: syncProblem(error.reason) } : {};
}

/** Forgets the server. What is on this device is the person's own again. */
async function forgetServer() {
  setSyncingMode('disabled');
  setServer(null);
  encryption.unloadAllKeys();
  await asyncStorage.removeItem('server-url');
  await asyncStorage.setItem('is-shared-server', false);
  await asyncStorage.multiRemove(['user-token', 'encrypt-keys', 'readOnly']);
  await detachBudgets();
}

async function endSession() {
  const token = await asyncStorage.getItem('user-token');
  const server = getServer();
  if (!token || !server) return;
  try {
    await post(server.SIGNUP_SERVER + '/logout', { token }, {}, 5000);
  } catch {
    // Signing out works without a connection too
    logger.log('Could not end the session on the server; signing out here.');
  }
}

/** Signs out; every budget stays on this device, on its own from now on. */
async function stopSyncing(): Promise<Outcome> {
  if (isForecastActive()) return { problem: 'forecast' };
  if (prefs.getPrefs()?.cloudFileId) await fullSync();
  await endSession();
  await forgetServer();
  return {};
}

/**
 * Signs out and leaves nothing of the shared budgets on this device. First
 * their last changes go out; if one can't be sent, nothing is removed.
 */
async function removeFromDevice(): Promise<Outcome> {
  if (isForecastActive()) return { problem: 'forecast' };
  const shared = (await getBudgets()).filter(budget => budget.cloudFileId);
  const files = await cloudStorage.listRemoteFiles();
  if (!files) return { problem: 'offline' };
  const isOnServer = (cloudFileId?: string) =>
    files.some(file => !file.deleted && file.fileId === cloudFileId);
  const removable = shared.filter(budget => isOnServer(budget.cloudFileId));

  for (const { id } of removable) {
    const loaded = await loadBudget({ id: id! });
    if (loaded.error) return { problem: 'failed' };
    const { error } = await syncBudget();
    if (error) return { problem: syncProblem(error.reason) };
  }

  if (prefs.getPrefs()?.id) await closeBudget();
  for (const { id } of removable) {
    if ((await deleteBudget({ id })) !== 'ok') return { problem: 'failed' };
  }
  await endSession();
  await forgetServer();
  return {};
}

/** Deletes the account and all it has on the server; not this device's copy. */
async function deleteAccount({ email }: { email: string }): Promise<Outcome> {
  if (isForecastActive()) return { problem: 'forecast' };
  const server = getServer();
  const token = await asyncStorage.getItem('user-token');
  if (!server || !token) return { problem: 'signed-out' };
  if (prefs.getPrefs()?.cloudFileId) await fullSync();
  try {
    await post(
      server.SIGNUP_SERVER + '/delete-account',
      { email },
      { 'X-ACTUAL-TOKEN': token },
    );
  } catch (error) {
    return problemOf(error);
  }
  await forgetServer();
  return {};
}
