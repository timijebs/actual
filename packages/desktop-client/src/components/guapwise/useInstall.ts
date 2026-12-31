import { useSyncExternalStore } from 'react';

import {
  detectBrowser,
  detectDevice,
  installRoute,
  isInstalledApp,
  safariVersion,
} from './installDevice';
import { getInstallSnapshot, subscribeInstall } from './installPrompt';

/** What the install screens need to know about this device. */
export function useInstall() {
  const offer = useSyncExternalStore(subscribeInstall, getInstallSnapshot);

  const ua = navigator.userAgent;
  const device = detectDevice({
    userAgent: ua,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
  });
  const browser = detectBrowser(ua);
  const alreadyInstalled =
    offer.installed ||
    isInstalledApp({
      standaloneMedia: window.matchMedia('(display-mode: standalone)').matches,
      navigatorStandalone: (navigator as { standalone?: boolean }).standalone,
    });

  return {
    device,
    browser,
    route: installRoute(
      device,
      browser,
      browser === 'safari' ? safariVersion(ua) : undefined,
    ),
    installed: alreadyInstalled,
    canPrompt: offer.canPrompt,
  };
}
