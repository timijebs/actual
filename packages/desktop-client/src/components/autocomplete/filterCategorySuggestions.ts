import { Fzf } from 'fzf';

type CategorySuggestion = {
  id: string;
  name: string;
  group?: { name: string };
};

function rankMatches<T extends CategorySuggestion>(
  items: T[],
  value: string,
  selector: (item: CategorySuggestion) => string,
): T[] {
  const itemsById = new Map(items.map(item => [item.id, item]));
  return new Fzf<CategorySuggestion[]>(items, {
    selector,
    limit: 100,
    casing: 'case-insensitive',
  })
    .find(value)
    .map(result => itemsById.get(result.item.id))
    .filter(item => item != null);
}

export function filterCategorySuggestions<T extends CategorySuggestion>(
  suggestions: T[],
  value: string,
): T[] {
  const splitItem = suggestions.find(s => s.id === 'split');
  const realSuggestions = suggestions.filter(s => s.id !== 'split');

  if (!value) {
    return suggestions;
  }

  // matches on the category name itself rank above matches that
  // only hit the group name
  const nameMatches = rankMatches(realSuggestions, value, item => item.name);

  const nameMatchIds = new Set(nameMatches.map(item => item.id));
  const groupMatches = rankMatches(
    realSuggestions.filter(item => !nameMatchIds.has(item.id)),
    value,
    item => (item.group ? item.group.name + ' ' + item.name : item.name),
  );

  const filtered = [...nameMatches, ...groupMatches].slice(0, 100);

  return splitItem ? [splitItem, ...filtered] : filtered;
}

/**
 * The same for GuapWise's picker, which draws its buttons around the list:
 * New category above it, Split below. The order has to match the screen,
 * because Enter picks by position. New category stays, so a name that isn't
 * there yet is never a dead end.
 */
export function filterPickerSuggestions<T extends CategorySuggestion>(
  suggestions: T[],
  value: string,
): T[] {
  if (!value) {
    return suggestions;
  }
  const button = (id: string) => suggestions.filter(item => item.id === id);
  const categories = suggestions.filter(item => item.group);
  return [
    ...button('new-category'),
    ...sortByGroup(filterCategorySuggestions(categories, value)),
    ...button('split'),
  ];
}

/** Keeps the best match first, with the rest of its group right behind it. */
function sortByGroup<T extends CategorySuggestion>(items: T[]): T[] {
  const groups = [...new Set(items.map(item => item.group?.name))];
  return groups.flatMap(name =>
    items.filter(item => item.group?.name === name),
  );
}
