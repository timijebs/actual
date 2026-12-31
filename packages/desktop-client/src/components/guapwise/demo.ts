import { useMetadataPref } from '#hooks/useMetadataPref';

/** The one file the demo lives in (the same id as in the engine). */
export const DEMO_BUDGET_ID = '_demo-budget';

const KEY = 'guapwise-demo-open';

export function useIsDemo() {
  const [budgetId] = useMetadataPref('id');
  return budgetId === DEMO_BUDGET_ID;
}

/**
 * Whether this tab starts in the demo: it came from a "Try the demo" link
 * (/?demo), or the demo was open when the page was refreshed, which phones do
 * by themselves. The last budget stays what it was.
 */
export function startsInDemo() {
  return (
    new URL(window.location.href).searchParams.has('demo') ||
    window.sessionStorage.getItem(KEY) != null
  );
}

/**
 * Takes the link's words out of the address, only now that the demo is there:
 * a refresh or an update while it was still loading has to start it again.
 */
export function demoHasOpened() {
  const url = new URL(window.location.href);
  if (url.searchParams.has('demo')) {
    url.searchParams.delete('demo');
    url.searchParams.delete('country');
    window.history.replaceState(window.history.state, '', url);
  }
}

/** Remembers, for this tab only, whether the demo is what's open. */
export function rememberDemo(isOpen: boolean) {
  if (isOpen) {
    window.sessionStorage.setItem(KEY, '1');
  } else {
    window.sessionStorage.removeItem(KEY);
  }
}
