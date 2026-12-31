import { useSyncExternalStore } from 'react';

/**
 * The two pop-ups any laptop screen can open: the gold + and the search.
 * They live in the sidebar and above the page, so it is kept outside React.
 */
type BarPopup = 'quick-add' | 'search' | null;

let current: BarPopup = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useBarPopup(): BarPopup {
  return useSyncExternalStore(subscribe, () => current);
}

export function setBarPopup(next: BarPopup) {
  current = next;
  listeners.forEach(listener => listener());
}
