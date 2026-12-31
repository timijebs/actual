import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { openApp, openBudget, openEveryScreen } from './guapwise-app';
import { pressKeys } from './page-models/mobile-budget-page';

/** The everyday things again, on a phone: other screens, the same budget. */

let page: Page;
let problems: string[] = [];

test.afterEach(async () => {
  await page?.close();
  expect(problems).toEqual([]);
});

const unassigned = (amount: string) =>
  page.getByRole('button', { name: `Unassigned ${amount}` });
const available = (name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name}: .* available`) });

test('the budget shows the same numbers as on a laptop', async ({
  browser,
}) => {
  ({ page, problems } = await openBudget(browser, 'phone'));
  await expect(unassigned('1,980.00')).toBeVisible();
  await expect(available('Groceries')).toHaveText('269.50');
  await expect(available('Rent')).toHaveText('700.00');
  await expect(available('Fun')).toHaveText('-45.25');
  await page.getByRole('link', { name: 'Accounts' }).click();
  await expect(
    page.getByRole('button', { name: /^Bank .*2,404\.25$/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^Savings .*500\.00$/ }),
  ).toBeVisible();
});

test('assigning money', async ({ browser }) => {
  ({ page, problems } = await openBudget(browser, 'phone'));
  await available('Trips').click();
  const sheet = page.getByRole('dialog', { name: 'Assign to Trips' });
  await pressKeys(sheet, '180');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(available('Trips')).toHaveText('180.00');
  await expect(unassigned('1,800.00')).toBeVisible();
});

test('a payment with quick add', async ({ browser }) => {
  ({ page, problems } = await openBudget(browser, 'phone'));
  await page.getByRole('button', { name: 'Add a transaction' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add a transaction' });
  await pressKeys(sheet, '19.5');
  // The shop brings its usual category and account along
  await sheet.getByRole('button', { name: 'Corner shop' }).click();
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(available('Groceries')).toHaveText('250.00');
  await expect(unassigned('1,980.00')).toBeVisible();

  await page.reload();
  await expect(available('Groceries')).toHaveText('250.00', {
    timeout: 30_000,
  });
});

test('a move between two accounts with quick add', async ({ browser }) => {
  ({ page, problems } = await openBudget(browser, 'phone'));
  await page.getByRole('link', { name: 'Accounts' }).click();
  await page.getByRole('button', { name: /^Bank .*2,404\.25$/ }).click();
  await page.getByRole('button', { name: 'Add a transaction' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('radio', { name: 'Transfer' }).click();
  await pressKeys(sheet, '100');
  // Opened from an account, it starts with that account
  await expect(sheet.getByRole('button', { name: 'From Bank' })).toBeVisible();
  await sheet.getByRole('button', { name: 'To Choose an account' }).click();
  await sheet.getByRole('button', { name: /^Savings/ }).click();
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole('link', { name: 'Accounts' }).click();
  await expect(
    page.getByRole('button', { name: /^Bank .*2,304\.25$/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^Savings .*600\.00$/ }),
  ).toBeVisible();
});

test('covering overspending', async ({ browser }) => {
  ({ page, problems } = await openBudget(browser, 'phone'));
  await page.getByRole('button', { name: 'Open Fun' }).click();
  await page
    .getByRole('dialog', { name: 'Fun' })
    .getByRole('button', { name: 'Cover' })
    .click();
  const cover = page.getByRole('dialog', { name: 'Cover Fun' });
  await cover.getByRole('button', { name: /^Groceries/ }).click();
  await expect(cover).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(available('Fun')).toHaveText('0.00');
  await expect(available('Groceries')).toHaveText('224.25');
  await expect(unassigned('1,980.00')).toBeVisible();
});

test('every screen opens', async ({ browser }) => {
  ({ page, problems } = await openApp(browser, 'phone'));
  await openEveryScreen(page);
  await page.getByRole('link', { name: 'More' }).click();
  await expect(
    page.getByRole('switch', { name: 'Hide amounts' }),
  ).toBeVisible();
});

test('a demo link opens again when it is refreshed too early', async ({
  browser,
}) => {
  ({ page, problems } = await openApp(browser, 'phone'));
  const demo = page.getByText('This budget is made up');
  // Refreshed before anything is there, it is still Nigeria's demo
  await page.goto('/?country=ng&demo', { waitUntil: 'commit' });
  await page.reload();
  await expect(demo).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/₦/).first()).toBeVisible();
  expect(new URL(page.url()).search).toBe('');

  // And once it is open, so does a refresh
  await page.reload();
  await expect(demo).toBeVisible({ timeout: 30_000 });
});
