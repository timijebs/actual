/**
 * The rules of the automatic backup folder, with no browser in them so they
 * can be tested: file names, what to tidy away, when a copy is due, and
 * when to nudge a browser that cannot write to a folder.
 */

/** How many daily copies of one budget stay in the folder. */
export const KEEP_COPIES = 14;

/** A new copy is made once the last one is this old. */
export const COPY_EVERY_MS = 20 * 60 * 60 * 1000;

/** Without any saved copy, ask for one after this long. */
export const REMIND_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/** After "Later", stay quiet for this long. */
export const REMIND_PAUSE_MS = 3 * 24 * 60 * 60 * 1000;

const PREFIX = 'GuapWise';

/** The budget's name as it can appear in a file name on any system. */
export function safeBudgetName(name: string | undefined | null): string {
  const cleaned = (name ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.-]+|[\s.-]+$/g, '')
    .slice(0, 60)
    .replace(/[\s.-]+$/g, '');
  return cleaned || 'budget';
}

function two(value: number) {
  return String(value).padStart(2, '0');
}

/** `2027-01-05` for the day on this device's clock. */
export function dayOf(date: Date): string {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** `GuapWise-My budget-2027-01-05.zip`: one file per budget per day. */
export function copyFileName(
  budgetName: string | undefined | null,
  date: Date,
  number = 1,
) {
  const again = number > 1 ? ` (${number})` : '';
  return `${PREFIX}-${safeBudgetName(budgetName)}-${dayOf(date)}${again}.zip`;
}

/**
 * The name for today's copy. A file of today that this budget didn't write
 * itself is never replaced: it can be the good copy of another budget with
 * the same name, such as the one this budget was just restored from.
 */
export function freeCopyName(
  budgetName: string | undefined | null,
  date: Date,
  fileNames: readonly string[],
  /** The file this budget wrote last on this device, if any. */
  lastFile: string | undefined,
): string {
  // Windows and macOS don't tell "Home" from "home"
  const taken = new Set(fileNames.map(name => name.toLowerCase()));
  for (let number = 1; ; number++) {
    const name = copyFileName(budgetName, date, number);
    if (name === lastFile || !taken.has(name.toLowerCase())) return name;
  }
}

function escapeForPattern(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Which files to delete so that only the newest copies of this budget stay.
 * Only files that GuapWise named itself are ever considered, so nothing the
 * user keeps in the same folder can be removed.
 */
export function copiesToRemove(
  fileNames: readonly string[],
  budgetName: string | undefined | null,
  keep = KEEP_COPIES,
): string[] {
  const pattern = new RegExp(
    `^${PREFIX}-${escapeForPattern(safeBudgetName(budgetName))}-\\d{4}-\\d{2}-\\d{2}(?: \\(\\d+\\))?\\.zip$`,
  );
  return fileNames
    .filter(name => pattern.test(name))
    .sort()
    .reverse()
    .slice(Math.max(0, keep));
}

/** Whether a new copy should be made now. */
export function isCopyDue(lastCopyAt: number | undefined, now: number) {
  return lastCopyAt == null || now - lastCopyAt >= COPY_EVERY_MS;
}

export type ReminderFacts = {
  /** A backup folder is chosen on this device. */
  hasFolder: boolean;
  /** This browser can write to a folder at all. */
  canUseFolder: boolean;
  /** The last copy saved by hand or to the folder, if any. */
  lastCopyAt: number | undefined;
  /** When this device first knew about the budget. */
  firstSeenAt: number | undefined;
  /** When the user last pressed "Later". */
  snoozedAt: number | undefined;
  /** The user turned the reminder off. */
  isOff: boolean;
  /** The budget is the demo, which holds nothing to lose. */
  isDemo: boolean;
  /** The budget lives on the user's own server, which keeps its own copies. */
  isOnServer: boolean;
  now: number;
};

export type ReminderKind = 'choose-folder' | 'save-copy';

/**
 * What to gently ask of the user, if anything: pick a backup folder where
 * the browser can use one, otherwise save a copy by hand. Only a week after
 * the budget first came to this device (or after the last copy), so a new
 * budget is not nagged on its first day, and never for the demo or a budget
 * that lives on the user's own server.
 */
export function reminderKind(facts: ReminderFacts): ReminderKind | null {
  if (
    facts.isOff ||
    facts.isDemo ||
    facts.isOnServer ||
    facts.hasFolder ||
    (facts.snoozedAt != null && facts.now - facts.snoozedAt < REMIND_PAUSE_MS)
  ) {
    return null;
  }
  const since = facts.lastCopyAt ?? facts.firstSeenAt;
  if (since == null || facts.now - since < REMIND_AFTER_MS) {
    return null;
  }
  return facts.canUseFolder ? 'choose-folder' : 'save-copy';
}

export type FolderStatus =
  | 'ready'
  | 'needs-permission'
  | 'folder-gone'
  | 'unsupported';

/** What to tell the user about a stored folder, from the browser's answer. */
export function statusFromPermission(
  permission: 'granted' | 'prompt' | 'denied' | 'error',
): FolderStatus {
  if (permission === 'granted') return 'ready';
  if (permission === 'error') return 'folder-gone';
  return 'needs-permission';
}
