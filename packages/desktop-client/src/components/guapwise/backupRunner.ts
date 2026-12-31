import { send } from '@actual-app/core/platform/client/connection';

import {
  copiesToRemove,
  copyFileName,
  freeCopyName,
  isCopyDue,
  statusFromPermission,
} from './backupFolder';
import {
  forgetFolderHandle,
  getBackupLive,
  getBackupState,
  loadFolderHandle,
  saveFolderHandle,
  setBackupLive,
  updateBackupState,
} from './backupStore';

/*
 * Chrome and Edge let a web app write to a folder the user picked. The
 * types for that are not in TypeScript's own, so the few parts used here
 * are described below.
 */
type Permission = 'granted' | 'prompt' | 'denied';
type FolderHandle = {
  name: string;
  queryPermission: (options: { mode: 'readwrite' }) => Promise<Permission>;
  requestPermission: (options: { mode: 'readwrite' }) => Promise<Permission>;
  getFileHandle: (
    name: string,
    options: { create: boolean },
  ) => Promise<{
    createWritable: () => Promise<{
      write: (data: Uint8Array) => Promise<void>;
      close: () => Promise<void>;
      abort: () => Promise<void>;
    }>;
  }>;
  removeEntry: (name: string) => Promise<void>;
  keys: () => AsyncIterable<string>;
};

type PickerWindow = {
  showDirectoryPicker?: (options: {
    id: string;
    mode: 'readwrite';
    startIn: 'documents';
  }) => Promise<FolderHandle>;
};

/** Whether this browser can write to a folder (Chrome, Edge, Opera). */
export function canUseFolder(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof (window as PickerWindow).showDirectoryPicker === 'function'
  );
}

function isHandle(value: unknown): value is FolderHandle {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as FolderHandle).queryPermission === 'function' &&
    typeof (value as FolderHandle).getFileHandle === 'function'
  );
}

export type CopyResult =
  | 'saved'
  | 'no-folder'
  | 'needs-permission'
  | 'folder-gone'
  | 'failed'
  | 'busy';

type Budget = { id: string; name: string | undefined };

function errorName(error: unknown) {
  return error instanceof Error ? error.name : '';
}

/**
 * Saves a copy of the open budget to the chosen folder and tidies the
 * oldest ones away. When `isTap` is true the user has just pressed a button,
 * which is the only time a browser lets us ask for the folder's permission.
 */
export async function saveCopy(
  budget: Budget,
  { isTap = false }: { isTap?: boolean } = {},
): Promise<CopyResult> {
  if (getBackupLive().isRunning) return 'busy';
  const stored = await loadFolderHandle();
  if (!isHandle(stored)) return 'no-folder';
  const folder = stored;

  setBackupLive({ isRunning: true });
  try {
    let permission: Permission | 'error';
    try {
      permission = await folder.queryPermission({ mode: 'readwrite' });
      if (permission !== 'granted' && isTap) {
        permission = await folder.requestPermission({ mode: 'readwrite' });
      }
    } catch {
      permission = 'error';
    }
    const status = statusFromPermission(permission);
    if (status === 'folder-gone') {
      setBackupLive({ problem: 'folder-gone', needsPermission: false });
      return 'folder-gone';
    }
    if (status === 'needs-permission') {
      setBackupLive({ needsPermission: true });
      return 'needs-permission';
    }

    const response = await send('export-budget');
    if ('error' in response && response.error) {
      setBackupLive({ problem: 'failed' });
      return 'failed';
    }
    if (!response.data) {
      setBackupLive({ problem: 'failed' });
      return 'failed';
    }

    const now = new Date();
    const namesBefore: string[] = [];
    for await (const name of folder.keys()) namesBefore.push(name);
    const fileName = freeCopyName(
      budget.name,
      now,
      namesBefore,
      getBackupState().lastFile[budget.id],
    );
    const file = await folder.getFileHandle(fileName, { create: true });
    const writable = await file.createWritable();
    try {
      await writable.write(response.data);
      // The browser swaps the finished file in only now, so a copy that
      // breaks half-way never replaces a good one
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => undefined);
      throw error;
    }

    const names = new Set([...namesBefore, fileName]);
    for (const name of copiesToRemove([...names], budget.name)) {
      await folder.removeEntry(name).catch(() => undefined);
    }

    updateBackupState(state => ({
      ...state,
      folderName: folder.name,
      lastCopyAt: { ...state.lastCopyAt, [budget.id]: now.getTime() },
      lastFile: { ...state.lastFile, [budget.id]: fileName },
    }));
    setBackupLive({ needsPermission: false, problem: null });
    return 'saved';
  } catch (error) {
    const gone = errorName(error) === 'NotFoundError';
    setBackupLive({ problem: gone ? 'folder-gone' : 'failed' });
    return gone ? 'folder-gone' : 'failed';
  } finally {
    setBackupLive({ isRunning: false });
  }
}

/** Saves a copy if the last one is old enough. Never asks the user for anything. */
export async function saveCopyIfDue(budget: Budget, now = Date.now()) {
  const state = getBackupState();
  if (!state.folderName) return 'no-folder';
  if (!isCopyDue(state.lastCopyAt[budget.id], now)) return 'saved';
  return saveCopy(budget);
}

/** Opens the browser's folder picker, remembers the choice, saves a first copy. */
export async function chooseFolder(
  budget: Budget,
): Promise<CopyResult | 'cancelled'> {
  const picker = (window as PickerWindow).showDirectoryPicker;
  if (!picker) return 'failed';
  let folder: FolderHandle;
  try {
    folder = await picker.call(window, {
      id: 'guapwise-backups',
      mode: 'readwrite',
      startIn: 'documents',
    });
  } catch (error) {
    // Closing the picker is not a problem; a blocked folder shows its own message
    if (errorName(error) === 'AbortError') return 'cancelled';
    setBackupLive({ problem: 'failed' });
    return 'failed';
  }
  await saveFolderHandle(folder);
  updateBackupState(state => ({
    ...state,
    folderName: folder.name,
    // Files of the same name in another folder are someone else's
    lastFile: {},
  }));
  setBackupLive({ needsPermission: false, problem: null });
  return saveCopy(budget, { isTap: true });
}

export async function stopBackups() {
  await forgetFolderHandle();
  updateBackupState(state => ({ ...state, folderName: null }));
  setBackupLive({ needsPermission: false, problem: null });
}

/** A copy saved by hand counts too: it is the last copy this device knows of. */
export function noteManualCopy(budgetId: string, now = Date.now()) {
  updateBackupState(state => ({
    ...state,
    lastCopyAt: { ...state.lastCopyAt, [budgetId]: now },
  }));
}

/** The first time this device opens a budget, so reminders can wait a week. */
export function noteBudgetSeen(budgetId: string, now = Date.now()) {
  if (getBackupState().firstSeenAt[budgetId] != null) return;
  updateBackupState(state => ({
    ...state,
    firstSeenAt: { ...state.firstSeenAt, [budgetId]: now },
  }));
}

/**
 * For browsers without folder access, and for the "Save a copy" nudge:
 * the same zip as Settings, Export, handed to the user as a download.
 */
export async function saveCopyByHand(
  budget: Budget,
  dialogTitle: string,
): Promise<boolean> {
  const response = await send('export-budget');
  if (('error' in response && response.error) || !response.data) return false;
  try {
    const now = new Date();
    await window.Actual.saveFile(
      response.data,
      copyFileName(budget.name, now),
      dialogTitle,
    );
  } catch {
    return false;
  }
  noteManualCopy(budget.id);
  return true;
}
