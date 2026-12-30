import { useSyncExternalStore } from 'react';

import type { GuideId } from './guideIds';
import type { ShowMeId } from './showMe';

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
  /** Where the user dragged the reader: its distance from the bottom right. */
  spot: { right: number; bottom: number } | null;
};

let current: GuideStoreState = {
  openId: null,
  isSmall: false,
  show: null,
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
  setState({ show: { id, step: 0 } });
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
export function stopShowMe({ isPhone = false } = {}) {
  setState({ show: null, isSmall: isPhone || current.isSmall });
}
