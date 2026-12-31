import type { Locator, Page } from '@playwright/test';

import { BootstrapPage } from './bootstrap-page';
import { BudgetPage } from './budget-page';

export class ConfigurationPage {
  readonly page: Page;
  readonly heading: Locator;

  constructor(page: Page) {
    this.page = page;

    this.heading = page.getByRole('heading');
  }

  /** The busy budget the tests were written for (loot-core/src/mocks). */
  async createTestFile() {
    await this.page
      .getByRole('button', { name: 'Try the demo', exact: true })
      .waitFor();
    await this.page.evaluate(() => {
      window.__actionsForMenu.createBudget({ testMode: true });
    });
    const budgetPage = new BudgetPage(this.page);
    // Wait for the budget page to be fully mounted before returning so
    // callers don't race the virtualized budget-table's layout step.
    await budgetPage.waitFor();
    return budgetPage;
  }

  /** What a visitor gets: GuapWise's own demo. */
  async createDemoFile() {
    await this.page.getByRole('button', { name: 'Try the demo' }).click();
    // The demo opens with its own welcome
    await this.page
      .getByRole('button', { name: 'Let me look around' })
      .click({ timeout: 30_000 });
    const budgetPage = new BudgetPage(this.page);
    await budgetPage.waitFor();
    return budgetPage;
  }

  async clickOnConnectServer() {
    await this.page
      .getByRole('button', { name: 'Connect to my own server' })
      .click();
  }

  async clickOnNoServer() {
    await this.page.getByRole('button', { name: "Don't use a server" }).click();
  }

  async clickOnStartSyncServer() {
    await this.page.getByRole('button', { name: 'Start' }).click();
    await this.page.waitForURL('**/bootstrap');
    return new BootstrapPage(this.page);
  }

  async startFresh() {
    await this.page.getByRole('button', { name: 'Start a new budget' }).click();

    const budgetPage = new BudgetPage(this.page);
    await budgetPage.waitFor();
    return budgetPage;
  }

  async importBudget(type: 'YNAB4' | 'nYNAB' | 'Actual', file: string) {
    const fileChooserPromise = this.page.waitForEvent('filechooser');
    await this.page
      .getByRole('button', { name: 'Bring my budget over' })
      .click();

    switch (type) {
      case 'YNAB4':
        await this.page
          .getByRole('button', {
            name: /^Old desktop app/,
          })
          .click();
        await this.page
          .getByRole('button', { name: 'Select zip file...' })
          .click();
        break;

      case 'nYNAB':
        await this.page
          .getByRole('button', { name: /^A saved budget file/ })
          .click();
        await this.page.getByRole('button', { name: 'Select file...' }).click();
        break;

      case 'Actual':
        await this.page
          .getByRole('button', {
            name: 'GuapWise backup A zip saved from GuapWise, or exported from Actual Budget',
          })
          .click();
        await this.page.getByRole('button', { name: 'Select file...' }).click();
        break;

      default:
        throw new Error(`Unrecognized import type: ${String(type)}`);
    }

    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(file);

    return new BudgetPage(this.page);
  }
}
