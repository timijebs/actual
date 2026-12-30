/**
 * A schedule's name as people should see it. Schedules made from a transaction
 * get a name with the time in milliseconds at the end, to keep it unique: only
 * the note in front of it means something to the user.
 */
export function getShownScheduleName(
  name: string | null | undefined,
): string | null {
  if (!name) return null;
  const shown = name.replace(/ - \d{13}$/, '');
  if (shown === name) return name;
  if (
    shown === 'Repeating transaction' ||
    /^Auto-created future transaction \(.*\)$/.test(shown)
  ) {
    return null;
  }
  return shown;
}
