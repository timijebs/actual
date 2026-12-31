import {
  copiesToRemove,
  COPY_EVERY_MS,
  copyFileName,
  dayOf,
  freeCopyName,
  isCopyDue,
  KEEP_COPIES,
  REMIND_AFTER_MS,
  REMIND_PAUSE_MS,
  reminderKind,
  safeBudgetName,
  statusFromPermission,
} from './backupFolder';

const DAY = 24 * 60 * 60 * 1000;

describe('copy file names', () => {
  it('uses the day on the device and a name any system accepts', () => {
    expect(copyFileName('My budget', new Date(2027, 0, 5, 23, 59))).toBe(
      'GuapWise-My budget-2027-01-05.zip',
    );
    expect(dayOf(new Date(2027, 11, 9))).toBe('2027-12-09');
  });

  it('cleans what a file name cannot hold', () => {
    expect(safeBudgetName('a/b:c*d?"e<f>g|h')).toBe('a-b-c-d--e-f-g-h');
    expect(safeBudgetName('  ..Home..  ')).toBe('Home');
    expect(safeBudgetName('')).toBe('budget');
    expect(safeBudgetName(undefined)).toBe('budget');
    expect(safeBudgetName('x'.repeat(100))).toHaveLength(60);
  });
});

describe("the name of today's copy", () => {
  const today = new Date(2027, 0, 5);
  const first = 'GuapWise-Home-2027-01-05.zip';
  const second = 'GuapWise-Home-2027-01-05 (2).zip';

  it('replaces the file this budget wrote itself', () => {
    expect(freeCopyName('Home', today, [first], first)).toBe(first);
    expect(freeCopyName('Home', today, [first, second], second)).toBe(second);
  });

  it('never takes a file of today from another budget of that name', () => {
    expect(freeCopyName('Home', today, [], undefined)).toBe(first);
    expect(freeCopyName('Home', today, [first], undefined)).toBe(second);
    expect(
      freeCopyName(
        'home',
        today,
        [first, second],
        'GuapWise-home-2027-01-04.zip',
      ),
    ).toBe('GuapWise-home-2027-01-05 (3).zip');
  });

  it('is tidied away like the others', () => {
    const old = 'GuapWise-Home-2027-01-04 (2).zip';
    expect(copiesToRemove([old, first, second], 'Home', 1)).toEqual([
      second,
      old,
    ]);
  });
});

describe('tidying old copies', () => {
  const names = (count: number, name = 'Home') =>
    Array.from(
      { length: count },
      (_, i) =>
        `GuapWise-${name}-2027-01-${String(i + 1).padStart(2, '0')}.zip`,
    );

  it('keeps the newest ones and removes the oldest', () => {
    const files = names(KEEP_COPIES + 2);
    expect(copiesToRemove(files, 'Home')).toEqual([
      'GuapWise-Home-2027-01-02.zip',
      'GuapWise-Home-2027-01-01.zip',
    ]);
    expect(copiesToRemove(names(KEEP_COPIES), 'Home')).toEqual([]);
  });

  it('never touches other budgets or the user own files', () => {
    const files = [
      ...names(20, 'Home'),
      ...names(20, 'Work'),
      'holiday.zip',
      'GuapWise-Home-notes.zip',
      'GuapWise-Home-2027-01-01.zip.bak',
      'GuapWise-Home Extra-2027-01-01.zip',
    ];
    const removed = copiesToRemove(files, 'Home');
    expect(removed).toHaveLength(6);
    expect(removed.every(name => /^GuapWise-Home-\d{4}/.test(name))).toBe(true);
  });

  it('treats a name with pattern characters as plain text', () => {
    const files = [
      'GuapWise-a+b (1)-2027-01-01.zip',
      'GuapWise-aab-2027-01-01.zip',
    ];
    expect(copiesToRemove(files, 'a+b (1)', 0)).toEqual([files[0]]);
  });
});

describe('when a copy is due', () => {
  it('is due at once without one, and again after about a day', () => {
    expect(isCopyDue(undefined, 1000)).toBe(true);
    expect(isCopyDue(1000, 1000 + COPY_EVERY_MS - 1)).toBe(false);
    expect(isCopyDue(1000, 1000 + COPY_EVERY_MS)).toBe(true);
  });
});

describe('the reminder to save a copy', () => {
  const base = {
    hasFolder: false,
    canUseFolder: false,
    lastCopyAt: undefined,
    firstSeenAt: 0,
    snoozedAt: undefined,
    isOff: false,
    isDemo: false,
    isOnServer: false,
    now: REMIND_AFTER_MS,
  };

  it('waits a week, counting from the last saved copy', () => {
    expect(reminderKind({ ...base, now: REMIND_AFTER_MS - 1 })).toBeNull();
    expect(reminderKind(base)).toBe('save-copy');
    expect(reminderKind({ ...base, lastCopyAt: 3 * DAY })).toBeNull();
    expect(reminderKind({ ...base, lastCopyAt: 3 * DAY, now: 10 * DAY })).toBe(
      'save-copy',
    );
  });

  it('suggests a folder where the browser can use one', () => {
    expect(reminderKind({ ...base, canUseFolder: true })).toBe('choose-folder');
    expect(reminderKind({ ...base, canUseFolder: true, hasFolder: true })).toBe(
      null,
    );
  });

  it('can be put off, turned off, and skips the demo and server budgets', () => {
    expect(reminderKind({ ...base, snoozedAt: base.now - 1 })).toBeNull();
    expect(
      reminderKind({ ...base, snoozedAt: base.now - REMIND_PAUSE_MS }),
    ).toBe('save-copy');
    expect(reminderKind({ ...base, isOff: true })).toBeNull();
    expect(reminderKind({ ...base, isDemo: true })).toBeNull();
    expect(reminderKind({ ...base, isOnServer: true })).toBeNull();
  });

  it('stays quiet for a budget it has never seen', () => {
    expect(reminderKind({ ...base, firstSeenAt: undefined })).toBeNull();
  });
});

describe('what the browser says about a stored folder', () => {
  it('maps to what the user is told', () => {
    expect(statusFromPermission('granted')).toBe('ready');
    expect(statusFromPermission('prompt')).toBe('needs-permission');
    expect(statusFromPermission('denied')).toBe('needs-permission');
    expect(statusFromPermission('error')).toBe('folder-gone');
  });
});
