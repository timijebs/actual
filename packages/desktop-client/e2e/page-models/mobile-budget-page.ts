import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { MobileAccountPage } from './mobile-account-page';

/** Budget on a phone: a list of categories, and a sheet for each of them. */
export class MobileBudgetPage {
  readonly page: Page;
  readonly heading: Locator;
  readonly monthButton: Locator;
  readonly previousMonthButton: Locator;
  readonly nextMonthButton: Locator;
  readonly unassignedButton: Locator;
  readonly budgetTable: Locator;
  readonly categoryRows: Locator;
  readonly sheet: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole('heading').first();
    this.monthButton = page.locator('button[data-month]');
    this.previousMonthButton = page.getByRole('button', {
      name: 'Previous month',
    });
    this.nextMonthButton = page.getByRole('button', { name: 'Next month' });
    this.budgetTable = page.getByTestId('budget-table');
    this.unassignedButton = this.budgetTable.getByRole('button', {
      name: /^(Unassigned|Assigned too much|Everything is assigned)/,
    });
    this.categoryRows = this.budgetTable.getByTestId('category-row');
    this.sheet = page.getByRole('dialog');
  }

  async waitFor(...options: Parameters<Locator['waitFor']>) {
    await this.budgetTable.waitFor(...options);
  }

  /** The names in the list, from top to bottom. */
  async getCategoryNames() {
    const labels = await this.categoryRows
      .getByRole('button', { name: /^Open / })
      .evaluateAll(buttons =>
        buttons.map(button => button.getAttribute('aria-label') ?? ''),
      );
    return labels.map(label => label.replace(/^Open /, ''));
  }

  async getSelectedMonth() {
    return (await this.monthButton.getAttribute('data-month')) ?? '';
  }

  async goToPreviousMonth() {
    return this.#goToMonth(this.previousMonthButton);
  }

  async goToNextMonth() {
    return this.#goToMonth(this.nextMonthButton);
  }

  async #goToMonth(button: Locator) {
    const month = await this.getSelectedMonth();
    await button.click();
    await expect(this.monthButton).not.toHaveAttribute('data-month', month);
    await this.#wheelRests();
    return this.getSelectedMonth();
  }

  /** The months are a wheel, and a button can't be pressed while it turns. */
  async #wheelRests() {
    const wheel = this.page.getByTestId('month-wheel');
    await expect
      .poll(() =>
        wheel.evaluate(async element => {
          const before = element.scrollLeft;
          await new Promise(resolve => setTimeout(resolve, 80));
          return element.scrollLeft === before;
        }),
      )
      .toBe(true);
  }

  /** What is left in a category; a tap on it opens the keypad. */
  available(name: string) {
    return this.budgetTable.getByRole('button', {
      name: new RegExp(`^${name}: .* available`),
    });
  }

  async openCategory(name: string) {
    await this.budgetTable
      .getByRole('button', { name: `Open ${name}`, exact: true })
      .click();
    const sheet = this.page.getByRole('dialog', { name });
    await sheet.waitFor();
    return sheet;
  }

  async openAssign(name: string) {
    await this.available(name).click();
    const sheet = this.page.getByRole('dialog', { name: `Assign to ${name}` });
    await sheet.waitFor();
    return sheet;
  }

  /** What a category got this month, as its sheet says it. */
  async getAssigned(name: string) {
    const sheet = await this.openCategory(name);
    const text = await sheet.getByText(/^Assigned/).textContent();
    await this.page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'hidden' });
    return (text ?? '').replace('Assigned', '').trim();
  }

  async openActivity(name: string) {
    const sheet = await this.openCategory(name);
    await sheet.getByRole('button', { name: 'Payments' }).click();
    return new MobileAccountPage(this.page);
  }

  async openMonthSheet() {
    await this.monthButton.click();
    const sheet = this.page.getByRole('dialog', { name: 'Choose a month' });
    await sheet.waitFor();
    return sheet;
  }

  async startEditing() {
    const sheet = await this.openMonthSheet();
    await sheet.getByRole('button', { name: /^Edit categories/ }).click();
    await this.page.getByRole('button', { name: 'Done' }).waitFor();
  }
}

/** Types an amount on the app's own keypad. */
export async function pressKeys(sheet: Locator, keys: string) {
  for (const key of keys) {
    const name = key === '.' ? 'Decimal point' : key;
    await sheet.getByRole('button', { name, exact: true }).click();
  }
}
