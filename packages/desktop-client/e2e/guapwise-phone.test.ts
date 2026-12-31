import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { openApp, openBudget, openEveryScreen } from './guapwise-app';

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
  page.getByRole('button', { name: `Open balance menu for ${name} category` });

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
    page.getByRole('button', { name: 'Bank 2,404.25' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Savings 500.00' }),
  ).toBeVisible();
});

test('assigning money', async ({ browser }) => {
  ({ page, problems } = await openBudget(browser, 'phone'));
  await page
    .getByRole('button', { name: 'Open budget menu for Trips category' })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Trips' });
  await sheet.getByRole('button', { name: '0.00' }).click();
  await page.keyboard.type('180');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(available('Trips')).toHaveText('180.00');
  await expect(unassigned('1,800.00')).toBeVisible();
});

test('a payment with quick add', async ({ browser }) => {
  ({ page, problems } = await openBudget(browser, 'phone'));
  await page.getByRole('button', { name: 'Add a transaction' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add a transaction' });
  await sheet.getByRole('textbox', { name: 'Amount' }).fill('19.50');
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

test('covering overspending', async ({ browser }) => {
  ({ page, problems } = await openBudget(browser, 'phone'));
  await available('Fun').click();
  await page.getByRole('button', { name: 'Cover overspending' }).click();
  await page.getByRole('option', { name: 'Groceries 269.50' }).click();
  await page
    .getByTestId('cover-modal')
    .getByRole('button', { name: 'Cover', exact: true })
    .click();
  await expect(available('Fun')).toHaveText('0.00');
  await expect(available('Groceries')).toHaveText('224.25');
  await expect(unassigned('1,980.00')).toBeVisible();
});

test('every screen opens', async ({ browser }) => {
  ({ page, problems } = await openApp(browser, 'phone'));
  await openEveryScreen(page);
});
