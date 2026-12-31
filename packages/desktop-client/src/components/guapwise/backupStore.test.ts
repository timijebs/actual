import { parseBackupState } from './backupStore';

describe('what a device remembers about backups', () => {
  it('starts empty and forgives anything that is not what it saved', () => {
    for (const raw of [null, '', 'oops', '42', 'null', '[]']) {
      expect(parseBackupState(raw).folderName).toBeNull();
      expect(parseBackupState(raw).remindersOff).toBe(false);
    }
  });

  it('reads what it saved and drops what does not fit', () => {
    const state = parseBackupState(
      JSON.stringify({
        folderName: 'Backups',
        lastCopyAt: { a: 5, b: 'x' },
        lastFile: { a: 'copy.zip', b: 5 },
        firstSeenAt: { a: 1 },
        snoozedAt: 9,
        remindersOff: true,
      }),
    );
    expect(state).toEqual({
      folderName: 'Backups',
      lastCopyAt: { a: 5 },
      lastFile: { a: 'copy.zip' },
      firstSeenAt: { a: 1 },
      snoozedAt: 9,
      remindersOff: true,
    });
  });
});
