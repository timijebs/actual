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
  // Samsung Internet says "Chrome" too, but has another menu.
  if (/SamsungBrowser/i.test(userAgent)) return 'other';
  if (/CriOS|Chrome|Chromium/i.test(userAgent)) return 'chrome';
  if (/Safari/i.test(userAgent)) return 'safari';
  return 'other';
}

/**
 * Safari's own version, such as 26. It is the one to trust: since version 26
 * Safari no longer says which iOS it runs on.
 */
export function safariVersion(userAgent: string): number {
  return Number(/Version\/(\d+)/.exec(userAgent)?.[1] ?? 0);
}

/** Which set of steps to show for this device and browser. */
export type InstallRoute =
  | 'iphone-safari'
  | 'iphone-safari-26'
  | 'iphone-safari-old'
  | 'iphone-chrome'
  | 'ipad-safari'
  | 'use-safari'
  | 'android-chrome'
  | 'android-firefox'
  | 'use-chrome'
  | 'laptop-chrome'
  | 'laptop-edge'
  | 'mac-safari'
  | 'windows-firefox'
  | 'use-chrome-or-edge';

export function installRoute(
  device: Device,
  browser: Browser,
  version = Infinity,
): InstallRoute {
  switch (device) {
    case 'iphone':
    case 'ipad':
      if (browser === 'chrome') return 'iphone-chrome';
      if (browser !== 'safari') return 'use-safari';
      if (device === 'ipad') return 'ipad-safari';
      // Version 26 moved Share into a menu of three dots, and 27 into the page
      // menu, whose button is a few lines inside the address bar
      if (version >= 27) return 'iphone-safari';
      return version >= 26 ? 'iphone-safari-26' : 'iphone-safari-old';
    case 'android':
      if (browser === 'chrome') return 'android-chrome';
      return browser === 'firefox' ? 'android-firefox' : 'use-chrome';
    default:
      if (browser === 'chrome') return 'laptop-chrome';
      if (browser === 'edge') return 'laptop-edge';
      // Safari 17 brought Add to Dock
      if (device === 'mac' && browser === 'safari' && version >= 17) {
        return 'mac-safari';
      }
      // Firefox 143 brought web apps, on Windows only
      if (device === 'windows' && browser === 'firefox') {
        return 'windows-firefox';
      }
      return 'use-chrome-or-edge';
  }
}

/** True when the app is already running as an installed app. */
export function isInstalledApp(env: {
  standaloneMedia: boolean;
  navigatorStandalone?: boolean;
}): boolean {
  return env.standaloneMedia || env.navigatorStandalone === true;
}
