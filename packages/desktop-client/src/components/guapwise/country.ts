import {
  GW_COUNTRIES,
  readCountry,
} from '@actual-app/core/shared/guapwise-country';
import type { GwCountry } from '@actual-app/core/shared/guapwise-country';

const KEY = 'guapwise-country';
/** Saved when someone asked for none of them, whatever their clock says. */
const NO_COUNTRY = 'none';

/** What a country changes for someone who starts there. */
const COUNTRIES: Record<
  GwCountry,
  { locale: string; timeZones: string[]; currency: string }
> = {
  NG: { locale: 'en-NG', timeZones: ['Africa/Lagos'], currency: 'NGN' },
};

export function countryDetails(country: GwCountry) {
  return COUNTRIES[country];
}

/**
 * A home page made for a country opens the app with its code: /?country=ng.
 * This device remembers it, for the budget someone starts there later. The
 * other home page's demo (/?demo) forgets it again, and /?country=eu turns the
 * touches off on a device that is on Lagos time. A demo's address keeps the
 * code until the demo is open (demoHasOpened), so a refresh opens the same one.
 */
export function rememberCountryFromAddress() {
  const url = new URL(window.location.href);
  const asked = url.searchParams.get('country');
  if (asked === null && !url.searchParams.has('demo')) {
    return;
  }
  const country = readCountry(asked);
  if (country) {
    window.localStorage.setItem(KEY, country);
  } else if (asked?.toLowerCase() === 'eu') {
    window.localStorage.setItem(KEY, NO_COUNTRY);
  } else {
    window.localStorage.removeItem(KEY);
  }
  if (asked !== null && !url.searchParams.has('demo')) {
    url.searchParams.delete('country');
    window.history.replaceState(window.history.state, '', url);
  }
}

/**
 * The country whose touches a new budget or the demo gets: the one the home
 * page asked for, or else the one this device's clock is set to. Phones in
 * Nigeria are often in American English, so the language says nothing.
 */
export function currentCountry(
  timeZone: string = Intl.DateTimeFormat().resolvedOptions().timeZone,
): GwCountry | null {
  const saved = window.localStorage.getItem(KEY);
  if (saved === NO_COUNTRY) {
    return null;
  }
  return (
    readCountry(saved) ??
    GW_COUNTRIES.find(country =>
      COUNTRIES[country].timeZones.includes(timeZone),
    ) ??
    null
  );
}
