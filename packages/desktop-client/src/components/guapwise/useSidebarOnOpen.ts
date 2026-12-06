import { useEffect } from 'react';

import { useGlobalPref } from '#hooks/useGlobalPref';
import { useSyncedPref } from '#hooks/useSyncedPref';

export type SidebarScreen = 'budget' | 'accounts' | 'insights';
export type SidebarChoice = 'pinned' | 'hidden' | 'keep';

/** What each screen does with the sidebar until the user picks otherwise. */
export const SIDEBAR_DEFAULTS: Record<SidebarScreen, SidebarChoice> = {
  budget: 'hidden',
  accounts: 'pinned',
  insights: 'pinned',
};

export function isSidebarChoice(value: unknown): value is SidebarChoice {
  return value === 'pinned' || value === 'hidden' || value === 'keep';
}

/** The choice for a screen, as saved in Settings or the default. */
export function useSidebarChoice(screen: SidebarScreen) {
  const [saved, setSaved] = useSyncedPref(`guapwise-sidebar-${screen}`);
  const choice = isSidebarChoice(saved) ? saved : SIDEBAR_DEFAULTS[screen];
  return [choice, setSaved] as const;
}

/**
 * Pins or hides the sidebar when a screen opens, as chosen in Settings.
 * `key` reopens it, e.g. another account.
 */
export function useSidebarOnOpen(screen: SidebarScreen, key?: string) {
  const [choice] = useSidebarChoice(screen);
  const [, setFloatingSidebar] = useGlobalPref('floatingSidebar');
  useEffect(() => {
    if (choice !== 'keep') {
      setFloatingSidebar(choice === 'hidden');
    }
    // `key` reopens the screen (another account), so it runs again.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [choice, key, setFloatingSidebar]);
}
