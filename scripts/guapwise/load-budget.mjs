#!/usr/bin/env node
// Opens the built GuapWise app in headless Chromium and loads a budget, so a
// check starts from a ready screen instead of clicking through the welcome
// screen each time.
//
//   1. yarn build:browser --skip-translations
//   2. PORT=3001 node packages/desktop-client/bin/serve-build.mjs &
//   3. node scripts/guapwise/load-budget.mjs demo [shot.png]
//      node scripts/guapwise/load-budget.mjs ynab /path/to/ynab-export.json [shot.png]
//
// From your own check script:
//   import { openBudget } from './scripts/guapwise/load-budget.mjs';
//   const { page, close } = await openBudget({ source: 'demo' });
// Playwright is a devDependency of desktop-client; Yarn hoists it to the root.
// oxlint-disable-next-line actual/no-extraneous-dependencies
import { chromium } from '@playwright/test';

const APP_URL = process.env.GW_URL ?? 'http://localhost:3001/';
// The cloud container's Chromium. Unset it to use Playwright's own browser.
const CHROMIUM = process.env.GW_CHROMIUM ?? '/opt/pw-browsers/chromium';

/**
 * @param {{ source: 'demo' | 'ynab', file?: string, width?: number, height?: number }} options
 * `file` is the YNAB JSON export, for source 'ynab'.
 */
export async function openBudget({ source, file, width = 1500, height = 900 }) {
  const browser = await chromium.launch({
    executablePath: CHROMIUM || undefined,
  });
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', error => console.error('PAGE ERROR:', error.message));
  await page.goto(APP_URL);

  if (source === 'demo') {
    await page.getByRole('button', { name: 'Try the demo' }).click();
  } else {
    await page.getByRole('button', { name: 'Bring my budget over' }).click();
    await page.getByRole('button', { name: /A saved budget file/ }).click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: /^Select file/ }).click();
    await (await chooser).setFiles(file);
  }

  // The budget screen is up once the sidebar's Budget link is there.
  await page.waitForURL('**/budget', { timeout: 180_000 });
  await page.waitForTimeout(2000);
  if (source === 'demo') {
    await page.getByRole('button', { name: 'Let me look around' }).click();
  }
  return { browser, page, close: () => browser.close() };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [source, ...rest] = process.argv.slice(2);
  const file = source === 'ynab' ? rest.shift() : undefined;
  const { page, close } = await openBudget({ source, file });
  if (rest[0]) {
    await page.screenshot({ path: rest[0] });
    console.log(`Saved ${rest[0]}`);
  }
  console.log(`Loaded ${source} budget at ${page.url()}`);
  await close();
}
