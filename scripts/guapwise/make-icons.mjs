// Builds every GuapWise app icon (home screen, favicon, Android maskable)
// from the logo the app itself shows: logo.svg in
// packages/desktop-client/src/components/guapwise. To change the logo,
// replace that SVG and run: node scripts/guapwise/make-icons.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// oxlint-disable-next-line actual/no-extraneous-dependencies
import { chromium } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));
const client = join(here, '../../packages/desktop-client');
const folder = join(client, 'public/guapwise');
const art = readFileSync(
  join(client, 'src/components/guapwise/logo.svg'),
  'utf8',
);
// The tile behind the artwork: GuapWise's raised aubergine.
const BACKGROUND = '#2C1F35';

// [file, size in px, share of the tile the artwork fills]
const ICONS = [
  ['icon-16.png', 16, 0.9],
  ['icon-32.png', 32, 0.86],
  ['apple-touch-icon.png', 180, 0.66],
  ['icon-192.png', 192, 0.7],
  ['icon-512.png', 512, 0.7],
  // Android crops maskable icons to a circle: keep the artwork in the middle.
  ['maskable-192.png', 192, 0.52],
  ['maskable-512.png', 512, 0.52],
];

// The cloud container's Chromium. Unset it to use Playwright's own browser.
const CHROMIUM = process.env.GW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const browser = await chromium.launch({
  executablePath: CHROMIUM || undefined,
});
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [file, size, share] of ICONS) {
  const inner = Math.round(size * share);
  // Details marked "fine" (the letters on the cash) only blur at tab size.
  const drawing =
    size > 32 ? art : art.replace(/<g class="fine">[\s\S]*?<\/g>/, '');
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:${BACKGROUND}">
      <div style="width:${inner}px;height:${inner}px">${drawing.replace('<svg ', '<svg width="100%" height="100%" ')}</div>
    </body>`,
  );
  await page.screenshot({ path: join(folder, file), omitBackground: false });
  console.log('wrote', file);
}
await browser.close();
