import { useSyncExternalStore } from 'react';

import type { DemoFacts, DemoStepId } from './demoTour';

/**
 * How far someone is in the demo. Kept outside React and never saved: the
 * demo is made anew each time it opens, and so is its guide.
 */
type DemoTour = {
  /** What the budget looked like at first; null until it has loaded. */
  start: DemoFacts | null;
  done: DemoStepId[];
  skipped: DemoStepId[];
  /** The next step shows itself as soon as this one is done. */
  isGuided: boolean;
  /** The words at the beginning, or at the end. */
  dialog: 'welcome' | 'end' | null;
};

const atFirst: DemoTour = {
  start: null,
  done: [],
  skipped: [],
  isGuided: false,
  dialog: 'welcome',
};

let current = atFirst;
const listeners = new Set<() => void>();

export function updateDemoTour(change: Partial<DemoTour>) {
  current = { ...current, ...change };
  listeners.forEach(listener => listener());
}

export function restartDemoTour() {
  updateDemoTour(atFirst);
}

export function skipDemoStep(id: DemoStepId) {
  if (!current.skipped.includes(id)) {
    updateDemoTour({ skipped: [...current.skipped, id] });
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDemoTour(): DemoTour {
  return useSyncExternalStore(subscribe, () => current);
}
