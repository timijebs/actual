/** Every word of the search is found somewhere in the text. */
export function matchesSearch(search: string, text: string) {
  const plain = (value: string) =>
    value
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '');
  const haystack = plain(text);
  return plain(search)
    .split(/\s+/)
    .filter(Boolean)
    .every(word => haystack.includes(word));
}
