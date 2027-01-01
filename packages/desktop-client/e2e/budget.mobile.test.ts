import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { ConfigurationPage } from './page-models/configuration-page';
import { pressKeys } from './page-models/mobile-budget-page';
import type { MobileBudgetPage } from './page-models/mobile-budget-page';
import { MobileNavigation } from './page-models/mobile-navigation';

test.describe('Mobile Budget', () => {
  let page: Page;
  let budgetPage: MobileBudgetPage;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    await page.setViewportSize({ width: 350, height: 600 });
    await page.goto('/');
    await new ConfigurationPage(page).createTestFile();
    budgetPage = await new MobileNavigation(page).goToBudgetPage();
    await budgetPage.waitFor();
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('lists the categories with what they have left', async () => {
    expect(await budgetPage.getCategoryNames()).toEqual([
      'Food',
      'Restaurants',
      'Entertainment',
      'Clothing',
      'General',
      'Gift',
      'Medical',
      'Savings',
      'Cell',
      'Internet',
      'Mortgage',
      'Water',
      'Power',
    ]);
    await expect(budgetPage.available('Food')).toHaveText(/\d/);
    await expect(page).toMatchThemeScreenshots();
  });

  test('goes from month to month', async () => {
    expect(await budgetPage.getSelectedMonth()).toBe('2017-01');
    await expect(budgetPage.monthButton).toHaveText('Jan');
    expect(await budgetPage.goToPreviousMonth()).toBe('2016-12');
    await expect(budgetPage.monthButton).toHaveText(/Dec\s*2016/);
    expect(await budgetPage.goToNextMonth()).toBe('2017-01');
    expect(await budgetPage.goToNextMonth()).toBe('2017-02');
  });

  test('jumps to a month from the month sheet', async () => {
    const sheet = await budgetPage.openMonthSheet();
    await sheet.getByRole('button', { name: 'March 2017' }).click();
    await expect(sheet).toBeHidden();
    await expect(budgetPage.monthButton).toHaveText('Mar');
  });

  test('assigns an amount typed on the keypad', async () => {
    const sheet = await budgetPage.openAssign('Food');
    await pressKeys(sheet, '123');
    await sheet.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(sheet).toBeHidden();
    expect(await budgetPage.getAssigned('Food')).toBe('123.00');
  });

  test('assigns the same as last month', async () => {
    await budgetPage.goToPreviousMonth();
    let sheet = await budgetPage.openAssign('Clothing');
    await pressKeys(sheet, '37.5');
    await sheet.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(sheet).toBeHidden();
    await budgetPage.goToNextMonth();

    sheet = await budgetPage.openAssign('Clothing');
    await sheet.getByRole('button', { name: /^Last month/ }).click();
    await sheet.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(sheet).toBeHidden();
    expect(await budgetPage.getAssigned('Clothing')).toBe('37.50');
  });

  test('assigns to one category after the other', async () => {
    const food = await budgetPage.openAssign('Food');
    await pressKeys(food, '50');
    await food.getByRole('button', { name: 'Next category' }).click();
    const restaurants = page.getByRole('dialog', {
      name: 'Assign to Restaurants',
    });
    await pressKeys(restaurants, '20');
    await restaurants
      .getByRole('button', { name: 'Save', exact: true })
      .click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await budgetPage.getAssigned('Food')).toBe('50.00');
    expect(await budgetPage.getAssigned('Restaurants')).toBe('20.00');
  });

  test('moves a category up in its group', async () => {
    await budgetPage.startEditing();
    await page.getByRole('button', { name: 'Move Gift up' }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(async () => {
      const names = await budgetPage.getCategoryNames();
      expect(names.slice(3, 6)).toEqual(['Clothing', 'Gift', 'General']);
    }).toPass();
  });

  test('asks where the money goes when a used group is deleted', async () => {
    await budgetPage.startEditing();
    await page.getByRole('button', { name: 'Change Usual Expenses' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(dialog.last()).toContainText(
      'Are you sure you want to delete it?',
    );
    await expect(
      dialog.last().getByRole('button', { name: 'Category' }),
    ).toBeVisible();
  });

  test('asks where the money goes when a used category is deleted', async () => {
    const sheet = await budgetPage.openCategory('Food');
    await sheet.getByRole('button', { name: 'Rename, hide or delete' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(dialog.last()).toContainText(
      'Are you sure you want to delete it?',
    );
    await expect(
      dialog.last().getByRole('button', { name: 'Category' }),
    ).toBeVisible();
  });

  test('shows the payments of a category', async () => {
    const activity = await budgetPage.openActivity('Food');
    await expect(activity.heading).toContainText('Food');
    await expect(activity.transactionList).toBeVisible();
  });

  test('opens the sum behind the unassigned amount', async () => {
    await budgetPage.unassignedButton.click();
    await expect(page.getByRole('dialog').getByRole('heading')).toHaveText(
      'Unassigned',
    );
  });
});
