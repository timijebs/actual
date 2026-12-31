import type { Locator, Page } from '@playwright/test';

/** GuapWise's Budget screen, on a laptop. */
export class BudgetPage {
  readonly page: Page;
  readonly budgetTable: Locator;

  constructor(page: Page) {
    this.page = page;
    this.budgetTable = page.getByTestId('budget-table');
  }

  /** The table only appears once the budget has loaded. */
  async waitFor(...options: Parameters<Locator['waitFor']>) {
    await this.budgetTable.waitFor(...options);
  }

  budgetedAmount(categoryName: string) {
    return this.budgetTable.getByRole('button', {
      name: `Edit assigned for ${categoryName}`,
    });
  }

  async setBudgetedAmount(categoryName: string, amount: string) {
    await this.budgetedAmount(categoryName).click();
    const input = this.budgetTable.getByRole('textbox', {
      name: `Assigned to ${categoryName}`,
    });
    await input.fill(amount);
    await input.press('Enter');
  }
}
