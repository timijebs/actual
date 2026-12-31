import { useSyncExternalStore } from 'react';

/**
 * What this device remembers about its backups. It lives on the device, not
 * in the budget: a folder on one computer means nothing on another.
 */
export type BackupState = {
  /** Name of the chosen folder, to show; null when none is chosen. */
  folderName: string | null;
  /** When the last copy was saved, by budget (milliseconds). */
  lastCopyAt: Record<string, number>;
  /** The file each budget wrote last in the folder. */
  lastFile: Record<string, string>;
  /** When this device first opened each budget. */
  firstSeenAt: Record<string, number>;
  /** When "Later" was last pressed on the reminder. */
  snoozedAt?: number;
  /** The reminder is turned off. */
  remindersOff: boolean;
};

const KEY = 'guapwise-backup';
const EMPTY: BackupState = {
  folderName: null,
  lastCopyAt: {},
  lastFile: {},
  firstSeenAt: {},
  remindersOff: false,
};

function entriesOf<T>(
  value: unknown,
  fits: (item: unknown) => item is T,
): Record<string, T> {
  if (typeof value !== 'object' || value === null) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, T] =>
      fits(entry[1]),
    ),
  );
}

const isNumber = (item: unknown) => typeof item === 'number';
const isText = (item: unknown) => typeof item === 'string';

/** Reads what was saved, forgiving anything that does not look right. */
export function parseBackupState(raw: string | null): BackupState {
  if (!raw) return EMPTY;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return EMPTY;
    const saved = value as Record<string, unknown>;
    return {
      folderName:
        typeof saved.folderName === 'string' ? saved.folderName : null,
      lastCopyAt: entriesOf(saved.lastCopyAt, isNumber),
      lastFile: entriesOf(saved.lastFile, isText),
      firstSeenAt: entriesOf(saved.firstSeenAt, isNumber),
      snoozedAt:
        typeof saved.snoozedAt === 'number' ? saved.snoozedAt : undefined,
      remindersOff: saved.remindersOff === true,
    };
  } catch {
    return EMPTY;
  }
}

let cachedRaw: string | null | undefined;
let cached: BackupState = EMPTY;
const listeners = new Set<() => void>();

function getSnapshot(): BackupState {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    // Storage can be off in private windows; the defaults do
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parseBackupState(raw);
  }
  return cached;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function getBackupState(): BackupState {
  return getSnapshot();
}

export function updateBackupState(change: (state: BackupState) => BackupState) {
  const next = change(getSnapshot());
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Not saved: the copy itself still happened
  }
  cachedRaw = undefined;
  listeners.forEach(listener => listener());
}

export function useBackupState(): BackupState {
  return useSyncExternalStore(subscribe, getSnapshot);
}

/* What is happening right now. It is not saved: it starts clean on a reload. */

export type BackupLive = {
  isRunning: boolean;
  /** The browser wants a tap before it lets GuapWise write to the folder. */
  needsPermission: boolean;
  /** The folder is gone or could not be written to. */
  problem: 'folder-gone' | 'failed' | null;
};

let live: BackupLive = {
  isRunning: false,
  needsPermission: false,
  problem: null,
};
const liveListeners = new Set<() => void>();

export function setBackupLive(change: Partial<BackupLive>) {
  live = { ...live, ...change };
  liveListeners.forEach(listener => listener());
}

export function getBackupLive() {
  return live;
}

export function useBackupLive(): BackupLive {
  return useSyncExternalStore(
    listener => {
      liveListeners.add(listener);
      return () => liveListeners.delete(listener);
    },
    () => live,
  );
}

/* The folder itself cannot go in localStorage: the browser hands it over as
   a handle that only IndexedDB can keep. */

const DB = 'guapwise-backup';
const STORE = 'folder';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = run(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function loadFolderHandle(): Promise<unknown> {
  try {
    return (await withStore('readonly', store => store.get('handle'))) ?? null;
  } catch {
    return null;
  }
}

export async function saveFolderHandle(handle: unknown): Promise<void> {
  await withStore('readwrite', store => store.put(handle, 'handle'));
}

export async function forgetFolderHandle(): Promise<void> {
  try {
    await withStore('readwrite', store => store.delete('handle'));
  } catch {
    // Nothing to forget
  }
}
