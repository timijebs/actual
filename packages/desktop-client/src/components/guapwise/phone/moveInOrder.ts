export type OrderedGroup = { id: string; categories: string[] };

/**
 * One step up or down for a category: past its neighbour, or into the next
 * group when it is at the edge of its own. `before` is the category it now
 * comes before, null for the end. Null when it can't go any further.
 */
export function stepCategory(
  groups: OrderedGroup[],
  categoryId: string,
  step: 'up' | 'down',
): { groupId: string; before: string | null } | null {
  const at = groups.findIndex(group => group.categories.includes(categoryId));
  if (at === -1) return null;
  const { id: groupId, categories } = groups[at];
  const index = categories.indexOf(categoryId);
  if (step === 'up') {
    if (index > 0) return { groupId, before: categories[index - 1] };
    const above = groups[at - 1];
    return above ? { groupId: above.id, before: null } : null;
  }
  if (index < categories.length - 1) {
    return { groupId, before: categories[index + 2] ?? null };
  }
  const below = groups[at + 1];
  return below
    ? { groupId: below.id, before: below.categories[0] ?? null }
    : null;
}

/** The same for a whole group: the group it now comes before. */
export function stepGroup(
  groups: string[],
  groupId: string,
  step: 'up' | 'down',
): { before: string | null } | null {
  const index = groups.indexOf(groupId);
  if (index === -1) return null;
  if (step === 'up') return index > 0 ? { before: groups[index - 1] } : null;
  return index < groups.length - 1
    ? { before: groups[index + 2] ?? null }
    : null;
}
