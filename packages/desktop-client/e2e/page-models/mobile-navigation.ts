import type { Locator, Page } from '@playwright/test';

import { MobileAccountPage } from './mobile-account-page';
import { MobileAccountsPage } from './mobile-accounts-page';
import { MobileBankSyncPage } from './mobile-bank-sync-page';
import { MobileBudgetPage } from './mobile-budget-page';
import { MobilePayeesPage } from './mobile-payees-page';
import { MobileRulesPage } from './mobile-rules-page';
import { MobileSchedulesPage } from './mobile-schedules-page';
import { MobileTagsPage } from './mobile-tags-page';
import { MobileTransactionEntryPage } from './mobile-transaction-entry-page';
import { SettingsPage } from './settings-page';

const ROUTES = {
  Budget: '/budget',
  Accounts: '/accounts',
  More: '/more',
};

export class MobileNavigation {
  readonly page: Page;
  readonly heading: Locator;
  readonly navbar: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole('heading');
    this.navbar = page.getByRole('navigation');
  }

  async #openTab(name: keyof typeof ROUTES) {
    if (!this.page.url().endsWith(ROUTES[name])) {
      await this.navbar.getByRole('link', { name }).click();
    }
  }

  /** A line on the More screen. */
  async #openFromMore(name: string) {
    await this.#openTab('More');
    await this.page.getByRole('button', { name }).click();
  }

  async goToBudgetPage() {
    await this.#openTab('Budget');
    const opened = new MobileBudgetPage(this.page);
    await opened.waitFor();
    return opened;
  }

  async goToAccountsPage() {
    await this.#openTab('Accounts');
    const opened = new MobileAccountsPage(this.page);
    await opened.waitFor();
    return opened;
  }

  async goToUncategorizedPage() {
    const button = this.page.getByRole('button', {
      name: /no category/,
    });
    await button.click();

    return new MobileAccountPage(this.page);
  }

  /** From the gold + to the full form. */
  async goToTransactionEntryPage() {
    await this.page.getByRole('button', { name: 'Add a transaction' }).click();
    await this.page.getByRole('button', { name: 'Split or more' }).click();
    const entryPage = new MobileTransactionEntryPage(this.page);
    await entryPage.waitFor();
    return entryPage;
  }

  async goToPayeesPage() {
    await this.#openFromMore('Payees');
    const opened = new MobilePayeesPage(this.page);
    await opened.waitFor();
    return opened;
  }

  async goToTagsPage() {
    // Not in GuapWise's own list of settings
    await this.page.evaluate(() => window.__navigate?.('/settings/tags'));

    const tagsPage = new MobileTagsPage(this.page);
    await tagsPage.waitFor();
    return tagsPage;
  }

  async goToSchedulesPage() {
    await this.#openFromMore('Bills and repeats');
    const opened = new MobileSchedulesPage(this.page);
    await opened.waitFor();
    return opened;
  }

  async goToRulesPage() {
    await this.#openFromMore('Rules');
    const opened = new MobileRulesPage(this.page);
    await opened.waitFor();
    return opened;
  }

  async goToBankSyncPage() {
    await this.#openFromMore('Bank connections');
    const opened = new MobileBankSyncPage(this.page);
    await opened.waitFor();
    return opened;
  }

  async goToSettingsPage() {
    await this.#openFromMore('Settings');
    const opened = new SettingsPage(this.page);
    await opened.waitFor();
    return opened;
  }
}
