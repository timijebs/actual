import { readFileSync } from 'node:fs';

import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  chooseBankFile,
  lookAround,
  openApp,
  openBudget,
  openEveryScreen,
} from './guapwise-app';
import { AccountPage } from './page-models/account-page';
import { SchedulesPage } from './page-models/schedules-page';

/**
 * The things people do every day, from start to end in a real browser. The
 * numbers are those of `guapwise-made-up-budget.ts`; the finer rules behind them have
 * their own tests next to the engine (`guapwise-*.test.ts` in loot-core).
 */

let page: Page;
let problems: string[] = [];

test.afterEach(async () => {
  await page?.close();
  expect(problems).toEqual([]);
});

const unassigned = () => page.locator('[data-guide="unassigned"]').first();
const assigned = (name: string) =>
  page.getByRole('button', { name: `Edit assigned for ${name}` });
const available = (name: string) =>
  page.getByRole('button', { name: `Move money for ${name}, ` });
const undo = () => page.getByRole('button', { name: 'Undo', exact: true });
const redo = () => page.getByRole('button', { name: 'Redo', exact: true });
const goTo = (name: string) =>
  page
    .getByRole('navigation', { name: 'Sidebar' })
    .getByRole('link', { name, exact: true })
    .click();

async function assign(name: string, amount: string) {
  await assigned(name).click();
  const field = page.getByRole('textbox', { name: `Assigned to ${name}` });
  await field.fill(amount);
  await field.press('Enter');
}

async function openAccount(name: string) {
  await goTo('All accounts');
  await page.getByRole('button', { name: 'Switch account' }).click();
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  const account = new AccountPage(page);
  await expect(account.accountName).toContainText(name);
  return account;
}

test.describe('with a budget', () => {
  test.beforeEach(async ({ browser }) => {
    ({ page, problems } = await openBudget(browser, 'laptop'));
  });

  test('a budget brought over shows the numbers of the old app', async () => {
    await expect(unassigned()).toContainText('1,980.00');
    await expect(available('Groceries')).toHaveText('269.50');
    await expect(available('Rent')).toHaveText('700.00');
    await expect(available('Fun')).toHaveText('-45.25');
    await expect(available('Trips')).toHaveText('0.00');
    await goTo('All accounts');
    await expect(new AccountPage(page).accountBalance).toHaveText('2,904.25');
  });

  test('assigning money, Undo, Redo, and opening the app again', async () => {
    await assign('Trips', '180');
    await expect(available('Trips')).toHaveText('180.00');
    await expect(unassigned()).toContainText('1,800.00');

    await undo().click();
    await expect(available('Trips')).toHaveText('0.00');
    await expect(unassigned()).toContainText('1,980.00');

    await redo().click();
    await expect(available('Trips')).toHaveText('180.00');
    await expect(unassigned()).toContainText('1,800.00');

    await page.reload();
    await expect(available('Trips')).toHaveText('180.00', { timeout: 30_000 });
    await expect(unassigned()).toContainText('1,800.00');

    // What is assigned stays there next month
    await page.getByRole('button', { name: 'Next month' }).click();
    await expect(available('Trips')).toHaveText('180.00');
    await expect(assigned('Trips')).toHaveText('0.00');
  });

  test('a payment added from Budget, then a search that opens it', async () => {
    await page.getByRole('button', { name: 'Add a payment' }).click();
    const form = page.getByRole('form', { name: 'Add a transaction' });
    await form.getByLabel('Amount').fill('19.50');
    await form.getByLabel('Paid to').fill('Night market');
    const category = form.getByLabel('Category');
    const groceries = category.getByRole('option', { name: /^Groceries/ });
    await category.selectOption(await groceries.getAttribute('value'));
    await expect(form.getByRole('status')).toContainText('250.00');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(form).toBeHidden();
    await expect(available('Groceries')).toHaveText('250.00');

    // One Undo takes the whole payment back
    await undo().click();
    await expect(available('Groceries')).toHaveText('269.50');
    await redo().click();
    await expect(available('Groceries')).toHaveText('250.00');

    await page.getByRole('button', { name: 'Search everything' }).click();
    await page.getByRole('combobox', { name: 'Command Bar' }).fill('all acc');
    await page.keyboard.press('Enter');
    await expect(new AccountPage(page).accountBalance).toHaveText('2,884.75');
    await expect(
      page.getByTestId('transaction-table').getByText('Night market'),
    ).toBeVisible();
  });

  test('a known payee typed by hand brings its usual category', async () => {
    await page.getByRole('button', { name: 'Add a payment' }).click();
    const form = page.getByRole('form', { name: 'Add a transaction' });
    await form.getByLabel('Amount').fill('19.50');
    await form.getByLabel('Paid to').fill('corner shop');
    await form.getByLabel('Paid to').press('Enter');
    await expect(form).toBeHidden();
    await expect(available('Groceries')).toHaveText('250.00');
  });

  test('the menu of a bill coming up is about that bill', async () => {
    await page.evaluate(() => window.__navigate('/schedules'));
    const bill = await new SchedulesPage(page).addNewSchedule();
    await bill.fill({ payee: 'Landlord', account: 'Bank', amount: 700 });
    await bill.add();
    await openAccount('Bank');
    await page.getByRole('button', { name: /^Scheduled transactions/ }).click();
    const rows = page.getByTestId('transaction-table').getByTestId('row');
    // Tick a real payment first: the menu must not act on that one
    await rows.filter({ hasText: 'Cinema' }).getByTestId('select').click();
    await rows
      .filter({ hasText: 'Landlord' })
      .first()
      .click({ button: 'right' });
    await expect(
      page.getByRole('button', { name: 'Skip next', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Delete', exact: true }),
    ).toBeHidden();
  });

  test('a saved copy opened on another device has the same numbers', async ({
    browser,
  }) => {
    await assign('Trips', '180');
    await expect(unassigned()).toContainText('1,800.00');
    await page.goto('/settings/general');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export data' }).click();
    const copy = readFileSync(await (await download).path());
    await page.close();

    ({ page, problems } = await openApp(browser, 'laptop'));
    await page.getByRole('button', { name: 'Bring my budget over' }).click();
    await page
      .getByRole('button', { name: /A zip saved from GuapWise/ })
      .click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: /^Select file/ }).click();
    await (
      await chooser
    ).setFiles({ name: 'copy.zip', mimeType: 'application/zip', buffer: copy });

    await expect(available('Trips')).toHaveText('180.00', { timeout: 30_000 });
    await expect(available('Groceries')).toHaveText('269.50');
    await expect(available('Fun')).toHaveText('-45.25');
    await expect(unassigned()).toContainText('1,800.00');
    await goTo('All accounts');
    await expect(new AccountPage(page).accountBalance).toHaveText('2,904.25');
  });

  test('covering overspending from another category', async () => {
    await available('Fun').click();
    await page
      .getByRole('combobox', { name: 'From' })
      .selectOption({ label: 'Groceries 269.50' });
    await page.getByRole('button', { name: 'OK', exact: true }).click();
    await expect(available('Fun')).toHaveText('0.00');
    await expect(available('Groceries')).toHaveText('224.25');
    await expect(unassigned()).toContainText('1,980.00');
  });

  test('assigning more than there is says so', async () => {
    await assign('Trips', '2000');
    await expect(unassigned()).toContainText('-20.00');
    await expect(unassigned()).toContainText('Assigned too much');
  });

  test('a payment reaches the account and its category', async () => {
    const account = await openAccount('Bank');
    await account.createSingleTransaction({
      payee: 'Corner shop',
      category: 'Groceries',
      debit: '19.50',
    });
    await expect(account.accountBalance).toHaveText('2,384.75');
    await goTo('Budget');
    await expect(available('Groceries')).toHaveText('250.00');
    await expect(unassigned()).toContainText('1,980.00');

    // Undo goes to where the change was made
    await undo().click();
    await expect(account.accountBalance).toHaveText('2,404.25');
    await goTo('Budget');
    await expect(available('Groceries')).toHaveText('269.50');
  });

  test('a transfer moves money and leaves the budget alone', async () => {
    const bank = await openAccount('Bank');
    await bank.createSingleTransaction({ payee: 'Savings', debit: '100' });
    await expect(bank.accountBalance).toHaveText('2,304.25');
    const savings = await openAccount('Savings');
    await expect(savings.accountBalance).toHaveText('600.00');

    // Deleting one half takes the other with it
    await savings.rightClickNthTransaction(0);
    await page.getByRole('button', { name: /^Delete/ }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Delete', exact: true })
      .click();
    await expect(savings.accountBalance).toHaveText('500.00');
    await openAccount('Bank');
    await expect(bank.accountBalance).toHaveText('2,404.25');
    await goTo('Budget');
    await expect(unassigned()).toContainText('1,980.00');
  });

  test('the same bank file twice adds its payments once', async () => {
    const account = await openAccount('Bank');
    const importFile = () =>
      chooseBankFile(page, () =>
        page.getByRole('button', { name: 'Import', exact: true }).click(),
      );
    await importFile();
    await page.getByRole('button', { name: 'Import 2 transactions' }).click();
    await expect(account.accountBalance).toHaveText('2,387.25');

    await importFile();
    await expect(
      page.getByRole('button', { name: 'Import 0 transactions' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(account.accountBalance).toHaveText('2,387.25');
  });

  test('trying things out in Forecast changes nothing for real', async () => {
    const forecast = page.getByRole('switch', { name: 'Forecast' });
    await forecast.click();
    // The screen starts again on the copy, which would lose an early click
    await expect(forecast).toBeChecked();
    await expect(forecast).toBeEnabled();
    await assign('Trips', '300');
    await expect(available('Trips')).toHaveText('300.00');
    await forecast.click();
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect(available('Trips')).toHaveText('0.00');
    await expect(unassigned()).toContainText('1,980.00');
  });

  test('Quick fill with what last month cost', async () => {
    await page.getByRole('button', { name: /^Last month's spending/ }).click();
    await expect(assigned('Groceries')).toHaveText('250.00');
    await expect(assigned('Rent')).toHaveText('700.00');
    await undo().click();
    await expect(assigned('Groceries')).toHaveText('300.00');
  });
});

test('a new budget, from the first account to the first category', async ({
  browser,
}) => {
  ({ page, problems } = await openApp(browser, 'laptop'));
  await page.getByRole('button', { name: 'Start a new budget' }).click();
  await expect(unassigned()).toContainText('0.00', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Not now' }).first().click();

  await page.getByRole('button', { name: 'Add account' }).first().click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Bank');
  await page.getByRole('textbox', { name: 'Balance' }).fill('1500');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(new AccountPage(page).accountBalance).toHaveText('1,500.00');

  await goTo('Budget');
  await expect(unassigned()).toContainText('1,500.00');
  await assign('🛒 Groceries', '400');
  await expect(available('🛒 Groceries')).toHaveText('400.00');
  await expect(unassigned()).toContainText('1,100.00');
});

test('the logo starts a new budget or shows all of them', async ({
  browser,
}) => {
  ({ page, problems } = await openBudget(browser));
  const logo = page.getByRole('button', { name: 'Your budgets' });
  const name = page.getByTestId('budget-name');
  const firstName = await name.innerText();
  await goTo('All accounts');

  await logo.click();
  await page.getByRole('button', { name: 'New budget', exact: true }).click();
  await expect(name).toBeVisible();
  await expect(name).not.toHaveText(firstName);
  await expect(page).toHaveURL(/\/budget$/);
  const secondName = await name.innerText();

  await logo.click();
  await page.getByRole('button', { name: 'All budgets', exact: true }).click();
  await expect(page.getByText(secondName, { exact: true })).toBeVisible();
  await page.getByText(firstName, { exact: true }).click();
  await expect(name).toHaveText(firstName);
});

test('every screen opens', async ({ browser }) => {
  ({ page, problems } = await openApp(browser, 'laptop'));
  await openEveryScreen(page);
});

test('the home page leads into a demo, and out of it', async ({ browser }) => {
  ({ page, problems } = await openApp(browser, 'laptop'));
  await page.goto('/?demo');
  const note = page.getByRole('dialog', { name: 'This budget is made up' });
  await expect(note).toBeVisible({ timeout: 30_000 });
  await expect(unassigned()).toContainText('37.07');
  await expect(available('🏠 Rent')).toContainText('720.00');

  await page.reload();
  await expect(note).toBeVisible({ timeout: 30_000 });

  await lookAround(page);
  await page.getByRole('button', { name: 'Start my own' }).click();
  await page.getByRole('button', { name: 'Start a new budget' }).click();
  await expect(unassigned()).toBeVisible({ timeout: 30_000 });
  await expect(note).toBeHidden();
});

test('in Nigeria: a demo and a new budget in naira, with an Excel statement', async ({
  browser,
}) => {
  ({ page, problems } = await openApp(browser, 'laptop'));
  await page.goto('/?country=ng&demo');
  await expect(unassigned()).toContainText('12,500', { timeout: 30_000 });
  await expect(available('🏠 Rent')).toContainText('700,000');

  await lookAround(page);
  await page.getByRole('button', { name: 'Start my own' }).click();
  await page.getByRole('button', { name: 'Start a new budget' }).click();
  await expect(assigned('🤝 Ajo')).toContainText('0.00', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Not now' }).first().click();

  await page.getByRole('button', { name: 'Add account' }).first().click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Bank');
  await page.getByRole('textbox', { name: 'Balance' }).fill('0');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  const account = new AccountPage(page);
  await expect(account.accountBalance).toContainText('0.00');

  // The table many banks send under the name of an Excel file
  const rows = [
    ['Account statement'],
    ['Trans. Date', 'Debits', 'Credits', 'Remarks'],
    ['01-Jan-2017', '', '480,000.00', 'Salary'],
    ['01-Jan-2017', '26.88', '', 'Transfer fee'],
    ['Total', '26.88', '480,000.00', ''],
  ];
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: 'statement.xls',
    mimeType: 'application/vnd.ms-excel',
    buffer: Buffer.from(
      `<table>${rows
        .map(cells => `<tr><td>${cells.join('</td><td>')}</td></tr>`)
        .join('')}</table>`,
    ),
  });
  await page.getByRole('button', { name: 'Import 2 transactions' }).click();
  await expect(account.accountBalance).toContainText('479,973.12');
});
