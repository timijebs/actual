import type { Browser, Page } from '@playwright/test';

import { expect } from './fixtures';
import { madeUpBudget } from './guapwise-made-up-budget';

const SIZES = {
  laptop: { viewport: { width: 1400, height: 900 } },
  phone: {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  },
};

/** The app on a new device, at the welcome screen. */
export async function openApp(browser: Browser, size: keyof typeof SIZES) {
  const page = await browser.newPage(SIZES[size]);
  const problems: string[] = [];
  page.on('pageerror', error => problems.push(error.message));
  await page.goto('/');
  return { page, problems };
}

/** The same, with the made-up budget brought over from its export. */
export async function openBudget(browser: Browser, size: keyof typeof SIZES) {
  const app = await openApp(browser, size);
  const { page } = app;
  await page.getByRole('button', { name: 'Bring my budget over' }).click();
  await page.getByRole('button', { name: /A saved budget file/ }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /^Select file/ }).click();
  await (
    await chooser
  ).setFiles({
    name: 'made-up-budget.json',
    mimeType: 'application/json',
    buffer: Buffer.from(madeUpBudget()),
  });

  // The app compares its own numbers with the ones in the file
  const check = page.getByRole('region', { name: 'Import check' });
  await expect(check).toContainText('everything matches', { timeout: 30_000 });
  // Right after an import the budget still settles, which can bring it back.
  // One notice shows at a time, so the first month waits until it is gone
  const firstMonth = page.getByRole('region', { name: 'Guided first month' });
  await expect(async () => {
    if (await check.isVisible()) {
      await check.getByRole('button', { name: 'Got it' }).click();
    }
    await expect(check).toBeHidden({ timeout: 1000 });
    await firstMonth
      .getByRole('button', { name: 'Not now' })
      .click({ timeout: 5000 });
  }).toPass();
  return app;
}

/** Chooses a bank file with these lines into the account on the screen. */
export async function chooseBankFile(page: Page, open: () => Promise<void>) {
  const chooser = page.waitForEvent('filechooser');
  await open();
  await (
    await chooser
  ).setFiles({
    name: 'bank.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      [
        'Date,Payee,Notes,Amount',
        '2017-01-01,Bakery,bread,-4.20',
        '2017-01-01,Bakery,cake,-12.80',
      ].join('\n'),
    ),
  });
}

/** Something only that screen says, once it has its numbers. */
const SCREENS: [path: string, says: string | RegExp][] = [
  ['/budget', 'Travel pass'],
  ['/accounts', 'Current account'],
  ['/reports?tab=breakdown', 'Total spending'],
  ['/reports?tab=trends', 'Average monthly spending'],
  ['/reports?tab=net-worth', 'Debts'],
  ['/reports?tab=income-expense', 'Net income'],
  ['/reports?tab=age-of-money', 'days'],
  ['/reports?tab=outlook', 'Lowest'],
  ['/schedules', 'Power company'],
  ['/payees', 'Bakery'],
  ['/rules', 'Scheduled bills'],
  ['/tags', /No tags/],
  ['/bank-sync', 'Savings'],
  ['/guides', 'first month'],
  ['/settings/general', 'Export data'],
  ['/settings/ai', 'server'],
  ['/settings/install', 'Put GuapWise on your'],
  ['/settings/advanced', 'Reset budget cache'],
];

/** Goes through the screens with the demo budget: none may be broken. */
/** Closes the welcome of the demo, which opens with it. */
export async function lookAround(page: Page) {
  await page
    .getByRole('button', { name: 'Let me look around' })
    .click({ timeout: 30_000 });
}

export async function openEveryScreen(page: Page) {
  await page.getByRole('button', { name: 'Try the demo' }).click();
  await page.waitForURL('**/budget', { timeout: 30_000 });
  await lookAround(page);
  for (const [path, says] of SCREENS) {
    await page.evaluate(to => window.__navigate?.(to), path);
    await expect(
      page.getByText(says).filter({ visible: true }).first(),
      `${path} opens`,
    ).toBeVisible();
    await expect(page.getByText('Something went wrong')).toHaveCount(0);
  }
}
