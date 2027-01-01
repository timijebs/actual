// Builds every GuapWise app icon (home screen, favicon, Android maskable)
// from the logo the app itself shows: logo.svg in
// packages/desktop-client/src/components/guapwise. To change the logo,
// replace that SVG and run: node scripts/guapwise/make-icons.mjs
// It also writes the copies the home page (home-page/) uses.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// oxlint-disable-next-line actual/no-extraneous-dependencies
import { chromium } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));
const client = join(here, '../../packages/desktop-client');
const folder = join(client, 'public/guapwise');
const homePage = join(here, '../../home-page');
const art = readFileSync(
  join(client, 'src/components/guapwise/logo.svg'),
  'utf8',
);
// Tabs, bookmarks, the taskbar and the desktop show the cash by itself. Only
// phones get a tile behind it (GuapWise's raised aubergine): an iPhone turns
// see-through parts black, and Android cuts its icons to a shape.
const BACKGROUND = '#2C1F35';

// [file, size in px, share of the picture the artwork fills, has a tile]
const ICONS = [
  ['icon-16.png', 16, 1, false],
  ['icon-32.png', 32, 1, false],
  ['icon-48.png', 48, 1, false],
  ['icon-192.png', 192, 0.96, false],
  ['icon-512.png', 512, 0.96, false],
  ['apple-touch-icon.png', 180, 0.66, true],
  // Android crops maskable icons to a circle: keep the artwork in the middle.
  ['maskable-192.png', 192, 0.52, true],
  ['maskable-512.png', 512, 0.52, true],
];

// The cloud container's Chromium. Unset it to use Playwright's own browser.
const CHROMIUM = process.env.GW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const browser = await chromium.launch({
  executablePath: CHROMIUM || undefined,
});
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [file, size, share, hasTile] of ICONS) {
  const inner = Math.round(size * share);
  // Details marked "fine" (the print on the cash) only blur at tab size.
  const drawing =
    size > 32 ? art : art.replace(/<g class="fine">[\s\S]*?<\/g>/, '');
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:${hasTile ? BACKGROUND : 'transparent'}">
      <div style="width:${inner}px;height:${inner}px">${drawing.replace('<svg ', '<svg width="100%" height="100%" ')}</div>
    </body>`,
  );
  await page.screenshot({ path: join(folder, file), omitBackground: !hasTile });
  console.log('wrote', file);
}
await browser.close();

// favicon.ico, for whoever asks for that name only (Google does): a list of
// the sizes, then the PNG files themselves
const sizes = [16, 32, 48];
const images = sizes.map(size =>
  readFileSync(join(folder, `icon-${size}.png`)),
);
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let start = head.length;
for (const [index, size] of sizes.entries()) {
  const entry = 6 + 16 * index;
  head.writeUInt8(size, entry);
  head.writeUInt8(size, entry + 1);
  head.writeUInt16LE(1, entry + 4);
  head.writeUInt16LE(32, entry + 6);
  head.writeUInt32LE(images[index].length, entry + 8);
  head.writeUInt32LE(start, entry + 12);
  start += images[index].length;
}
const favicon = Buffer.concat([head, ...images]);
writeFileSync(join(client, 'public/favicon.ico'), favicon);
writeFileSync(join(homePage, 'favicon.ico'), favicon);
for (const file of ['icon-32.png', 'icon-192.png', 'apple-touch-icon.png']) {
  copyFileSync(join(folder, file), join(homePage, 'pictures', file));
}
console.log('wrote favicon.ico and the home page copies');
// Browsers keep an icon until its address changes
console.log('Now raise ?v= on the icons in index.html and site.webmanifest');
