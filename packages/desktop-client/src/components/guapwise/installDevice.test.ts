import { describe, expect, it } from 'vitest';

import {
  detectBrowser,
  detectDevice,
  installRoute,
  isInstalledApp,
  safariVersion,
} from './installDevice';

const iphoneSafari =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const iphoneSafari26 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1';
const samsungInternet =
  'Mozilla/5.0 (Linux; Android 14; SM-N970F) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0 Mobile Safari/537.36';
const iphoneChrome =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1';
const androidChrome =
  'Mozilla/5.0 (Linux; Android 14; SM-N970F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
const windowsEdge =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0';
const windowsChrome =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const macSafari =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const windowsFirefox =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0';

describe('detectDevice', () => {
  it('recognises phones and laptops', () => {
    expect(detectDevice({ userAgent: iphoneSafari })).toBe('iphone');
    expect(detectDevice({ userAgent: androidChrome })).toBe('android');
    expect(detectDevice({ userAgent: windowsEdge })).toBe('windows');
    expect(detectDevice({ userAgent: macSafari, maxTouchPoints: 0 })).toBe(
      'mac',
    );
  });

  it('treats a touch-screen "Mac" as an iPad', () => {
    expect(detectDevice({ userAgent: macSafari, maxTouchPoints: 5 })).toBe(
      'ipad',
    );
  });
});

describe('detectBrowser', () => {
  it('tells apart browsers that share words in their name', () => {
    expect(detectBrowser(iphoneSafari)).toBe('safari');
    expect(detectBrowser(iphoneChrome)).toBe('chrome');
    expect(detectBrowser(windowsEdge)).toBe('edge');
    expect(detectBrowser(windowsChrome)).toBe('chrome');
    expect(detectBrowser(windowsFirefox)).toBe('firefox');
    expect(detectBrowser(samsungInternet)).toBe('other');
  });
});

describe('installRoute', () => {
  it('knows where an iPhone keeps its Share button', () => {
    expect(
      installRoute('iphone', 'safari', safariVersion(iphoneSafari26)),
    ).toBe('iphone-safari-26');
    expect(installRoute('iphone', 'safari', 27)).toBe('iphone-safari');
    expect(installRoute('iphone', 'safari', safariVersion(iphoneSafari))).toBe(
      'iphone-safari-old',
    );
    expect(installRoute('iphone', 'chrome')).toBe('iphone-chrome');
    expect(installRoute('iphone', 'firefox')).toBe('use-safari');
    expect(installRoute('ipad', 'safari')).toBe('ipad-safari');
  });

  it('covers laptops', () => {
    expect(installRoute('windows', 'edge')).toBe('laptop-edge');
    expect(installRoute('mac', 'chrome')).toBe('laptop-chrome');
    expect(installRoute('mac', 'safari', 18)).toBe('mac-safari');
    expect(installRoute('mac', 'safari', 16)).toBe('use-chrome-or-edge');
    expect(installRoute('windows', 'firefox')).toBe('windows-firefox');
    expect(installRoute('linux', 'firefox')).toBe('use-chrome-or-edge');
  });

  it('covers Android', () => {
    expect(installRoute('android', 'chrome')).toBe('android-chrome');
    expect(installRoute('android', 'firefox')).toBe('android-firefox');
    expect(installRoute('android', detectBrowser(samsungInternet))).toBe(
      'use-chrome',
    );
  });
});

describe('isInstalledApp', () => {
  it('is true for either signal', () => {
    expect(isInstalledApp({ standaloneMedia: true })).toBe(true);
    expect(
      isInstalledApp({ standaloneMedia: false, navigatorStandalone: true }),
    ).toBe(true);
    expect(isInstalledApp({ standaloneMedia: false })).toBe(false);
  });
});
