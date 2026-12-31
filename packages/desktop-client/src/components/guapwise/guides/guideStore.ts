import { useSyncExternalStore } from 'react';

import type { GuideId } from './guideIds';
import type { ShowMeId } from './showMe';

/**
 * How a "Show me" ended: stopped halfway, read to its last button, or the
 * last thing it pointed at was used.
 */
type ShowMeEnd = 'stopped' | 'read' | 'used';

/**
 * What is open right now: the guide in the reader, and a running "Show me".
 * It lives outside React so any screen can open a guide, and so a guide
 * stays open while the screens behind it change.
 */
type GuideStoreState = {
  openId: GuideId | null;
  /** The reader is tucked away to a small button. */
  isSmall: boolean;
  show: { id: ShowMeId; step: number } | null;
  /** The last "Show me" that ended, and how. */
  ended: { id: ShowMeId; how: ShowMeEnd } | null;
  /** Where the user dragged the reader: its distance from the bottom right. */
  spot: { right: number; bottom: number } | null;
};

let current: GuideStoreState = {
  openId: null,
  isSmall: false,
  show: null,
  ended: null,
  spot: null,
};
const listeners = new Set<() => void>();

function setState(next: Partial<GuideStoreState>) {
  current = { ...current, ...next };
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useGuideStore(): GuideStoreState {
  return useSyncExternalStore(subscribe, () => current);
}

export function openGuide(id: GuideId) {
  setState({ openId: id, isSmall: false, show: null });
}

export function closeGuide() {
  setState({ openId: null, isSmall: false });
}

export function setGuideSmall(isSmall: boolean) {
  setState({ isSmall });
}

export function moveGuide(spot: { right: number; bottom: number }) {
  setState({ spot });
}

export function startShowMe(id: ShowMeId) {
  setState({ show: { id, step: 0 }, ended: null });
}

export function goToShowMeStep(step: number) {
  if (current.show) {
    setState({ show: { ...current.show, step } });
  }
}

/**
 * Ends "Show me". The guide it was started from is still there; on a phone
 * it comes back small, so it doesn't cover what was just shown.
 */
export function stopShowMe({
  isPhone = false,
  how = 'stopped',
}: { isPhone?: boolean; how?: ShowMeEnd } = {}) {
  setState({
    show: null,
    ended: current.show ? { id: current.show.id, how } : current.ended,
    isSmall: isPhone || current.isSmall,
  });
}
