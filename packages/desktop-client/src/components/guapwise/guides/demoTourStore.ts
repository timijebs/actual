import { useSyncExternalStore } from 'react';

import { DEMO_STEPS } from './demoTour';
import type { DemoFacts, DemoStepId, DemoTaskId } from './demoTour';

/**
 * How far someone is in the demo. Kept outside React. The demo is made anew
 * each time it opens, and so is its guide; only a refresh, which phones do by
 * themselves, keeps what was done.
 */
type DemoTour = {
  /** What the budget looked like at first; null until it has loaded. */
  start: DemoFacts | null;
  done: DemoStepId[];
  skipped: DemoStepId[];
  /** One step leads to the next, until they stop it. */
  isGuided: boolean;
  /** What was just done, while it says why that matters. */
  lesson: DemoTaskId | null;
  /** The words at the beginning, or at the end. */
  dialog: 'welcome' | 'end' | null;
};

const atFirst: DemoTour = {
  start: null,
  done: [],
  skipped: [],
  isGuided: false,
  lesson: null,
  dialog: 'welcome',
};

const KEY = 'guapwise-demo-tour';

/** What was done before a refresh, unless this is a new visit to the demo. */
function readSaved(): Partial<DemoTour> | null {
  try {
    if (new URL(window.location.href).searchParams.has('demo')) return null;
    const saved: unknown = JSON.parse(
      window.sessionStorage.getItem(KEY) ?? 'null',
    );
    if (typeof saved !== 'object' || saved === null) return null;
    const ids = (value: unknown) =>
      DEMO_STEPS.filter(id => Array.isArray(value) && value.includes(id));
    return {
      done: ids('done' in saved ? saved.done : null),
      skipped: ids('skipped' in saved ? saved.skipped : null),
      dialog: null,
    };
  } catch {
    return null;
  }
}

let saved = readSaved();
let isDemoOpen = false;
let current = atFirst;
const listeners = new Set<() => void>();

export function updateDemoTour(change: Partial<DemoTour>) {
  current = { ...current, ...change };
  if (isDemoOpen && current.dialog !== 'welcome') {
    const { done, skipped } = current;
    window.sessionStorage.setItem(KEY, JSON.stringify({ done, skipped }));
  }
  listeners.forEach(listener => listener());
}

/** Another budget opened, or none: a demo starts from its first step. */
export function restartDemoTour(isDemo: boolean) {
  if (isDemoOpen) window.sessionStorage.removeItem(KEY);
  isDemoOpen = isDemo;
  updateDemoTour({ ...atFirst, ...(isDemo ? saved : null) });
  if (isDemo) saved = null;
}

export function skipDemoStep(id: DemoStepId) {
  if (!current.skipped.includes(id)) {
    updateDemoTour({ skipped: [...current.skipped, id] });
  }
}

export function finishDemoStep(id: DemoStepId) {
  if (!current.done.includes(id)) {
    updateDemoTour({
      done: DEMO_STEPS.filter(
        each => each === id || current.done.includes(each),
      ),
    });
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getDemoTour() {
  return current;
}

export function useDemoTour(): DemoTour {
  return useSyncExternalStore(subscribe, () => current);
}
