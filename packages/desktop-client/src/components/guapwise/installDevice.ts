/**
 * Works out which device and browser the app is open on, so the install guide
 * can open on the right steps. Pure functions: the page passes in what the
 * browser says about itself.
 */

export type Device =
  | 'iphone'
  | 'ipad'
  | 'android'
  | 'mac'
  | 'windows'
  | 'linux';
export type Browser = 'safari' | 'chrome' | 'edge' | 'firefox' | 'other';

export type DeviceInfo = {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
};

export function detectDevice(info: DeviceInfo): Device {
  const ua = info.userAgent;
  if (/iPhone|iPod/i.test(ua)) return 'iphone';
  if (/iPad/i.test(ua)) return 'ipad';
  // iPadOS asks for the desktop site and calls itself a Mac, but has a screen
  // you can touch; real Macs report no touch points.
  if (/Macintosh/i.test(ua) && (info.maxTouchPoints ?? 0) > 1) return 'ipad';
  if (/Android/i.test(ua)) return 'android';
  if (/Macintosh|Mac OS X/i.test(ua) || /^Mac/i.test(info.platform ?? '')) {
    return 'mac';
  }
  if (/Windows/i.test(ua) || /^Win/i.test(info.platform ?? '')) {
    return 'windows';
  }
  return 'linux';
}

export function detectBrowser(userAgent: string): Browser {
  // Order matters: Edge and the iOS browsers also say "Safari" or "Chrome".
  if (/Edg(e|A|iOS)?\//i.test(userAgent)) return 'edge';
  if (/FxiOS|Firefox/i.test(userAgent)) return 'firefox';
  if (/CriOS|Chrome|Chromium/i.test(userAgent)) return 'chrome';
  if (/Safari/i.test(userAgent)) return 'safari';
  return 'other';
}

/** Which set of steps to show for this device and browser. */
export type InstallRoute =
  | 'iphone-safari'
  | 'iphone-other'
  | 'ipad-safari'
  | 'ipad-other'
  | 'android-chrome'
  | 'android-other'
  | 'laptop-chrome'
  | 'mac-safari'
  | 'laptop-firefox'
  | 'laptop-other';

export function installRoute(device: Device, browser: Browser): InstallRoute {
  switch (device) {
    case 'iphone':
      return browser === 'safari' ? 'iphone-safari' : 'iphone-other';
    case 'ipad':
      return browser === 'safari' ? 'ipad-safari' : 'ipad-other';
    case 'android':
      return browser === 'chrome' || browser === 'edge'
        ? 'android-chrome'
        : 'android-other';
    default:
      // Chrome and Edge install the same way on every laptop.
      if (device === 'mac' && browser === 'safari') return 'mac-safari';
      if (browser === 'chrome' || browser === 'edge') return 'laptop-chrome';
      if (browser === 'firefox') return 'laptop-firefox';
      return 'laptop-other';
  }
}

/** True when the app is already running as an installed app. */
export function isInstalledApp(env: {
  standaloneMedia: boolean;
  navigatorStandalone?: boolean;
}): boolean {
  return env.standaloneMedia || env.navigatorStandalone === true;
}
