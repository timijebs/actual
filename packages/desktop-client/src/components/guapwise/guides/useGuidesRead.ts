import { useForecast } from '#components/guapwise/forecast/forecastStore';
import { useSyncedPref } from '#hooks/useSyncedPref';

import { isGuideId } from './guideIds';
import type { GuideId } from './guideIds';

/** Reads the saved list of guides; anything unreadable counts as none. */
export function parseGuidesRead(value: string | undefined): GuideId[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter(isGuideId) : [];
  } catch {
    return [];
  }
}

/** The guides the user has opened, on any of their devices. */
export function useGuidesRead() {
  const [saved, save] = useSyncedPref('guapwise-guide-read');
  const isForecast = useForecast().status.active;
  const read = parseGuidesRead(saved);

  function markRead(id: GuideId) {
    // A forecast is a copy that is thrown away, so nothing is kept in it
    if (!isForecast && !read.includes(id)) {
      save(JSON.stringify([...read, id]));
    }
  }

  return { read, markRead };
}
