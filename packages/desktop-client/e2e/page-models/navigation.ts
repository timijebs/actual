import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { AccountPage } from './account-page';
import { BankSyncPage } from './bank-sync-page';
import { BudgetPage } from './budget-page';
import { PayeesPage } from './payees-page';
import { RulesPage } from './rules-page';
import { SchedulesPage } from './schedules-page';
import { SettingsPage } from './settings-page';

type AccountEntry = {
  name: string;
  balance: number;
  offBudget: boolean;
};

/**
 * Click a React Aria <Button> via a programmatic browser-side click.
 *
 * React Aria components re-render on focus state changes (`data-focused`,
 * `data-focus-visible`). Under parallel CI load, Playwright's `.click()`
 * stability check often sees the DOM node get detached and re-mounted
 * mid-action, leading to "element was detached from the DOM, retrying"
 * loops that exhaust the test timeout.
 *
 * `dispatchEvent('click')` is documented to skip stability checks but
 * dispatches a generic `Event` that React Aria's pointer-based onPress
 * does not respond to, so it doesn't actually activate the button.
 *
 * Calling `.click()` inside `page.evaluate` runs synchronously in the
 * browser: querySelector + click happen in one JS task with no CDP
 * roundtrip in between, so React has no chance to re-render between
 * resolution and click. HTMLElement.click() dispatches a real MouseEvent
 * that React Aria handles correctly.
 */
async function clickReactAriaButton(locator: Locator): Promise<void> {
  await locator.evaluate((el: HTMLElement) => el.click());
}

/**
 * Fill a React-controlled input via the native value setter + input event.
 *
 * React's controlled inputs respond to `input` events to update state.
 * Playwright's `.fill()` clears + types, dispatching multiple events that
 * each cause React Aria's input wrappers to re-render. Under load this
 * loops indefinitely as `.fill()`'s editability check keeps seeing
 * detached nodes.
 *
 * The native value setter pattern (https://stackoverflow.com/q/23892547)
 * sets the value once and dispatches a single input event. React
 * processes one state update and one re-render, then the input is stable.
 */
async function fillReactInput(locator: Locator, value: string): Promise<void> {
  await locator.evaluate((el, val) => {
    const input = el as HTMLInputElement;
    // oxlint-disable-next-line typescript/unbound-method -- documented React-controlled-input pattern
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set;
    setter?.call(input, val);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

export class Navigation {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  /** The accounts are only in the sidebar while it is open. */
  async openSidebar() {
    const pin = this.page.getByRole('button', {
      name: 'Pin sidebar',
      exact: true,
    });
    const unpin = this.page.getByRole('button', {
      name: 'Unpin sidebar',
      exact: true,
    });
    await pin.or(unpin).waitFor();
    if (await pin.isVisible()) {
      await pin.click();
      await unpin.waitFor();
    }
  }

  /** An account's row, or the "All accounts" link above them. */
  async accountInSidebar(accountName: string) {
    await this.openSidebar();
    const sidebar = this.page.getByRole('navigation', { name: 'Sidebar' });
    const name = new RegExp(`^${accountName}`);
    return sidebar
      .getByRole('row', { name })
      .or(sidebar.getByRole('link', { name }))
      .first();
  }

  async goToAccountPage(
    accountName: string,
    title: string | RegExp = new RegExp(accountName, 'i'),
  ) {
    await (await this.accountInSidebar(accountName)).click();

    // The account before stays on screen for a moment, and what is filtered
    // there goes when the new one comes
    const accountPage = new AccountPage(this.page);
    await expect(accountPage.accountName).toHaveText(title);
    return accountPage;
  }

  async goToBudgetPage() {
    await this.page.getByRole('link', { name: 'Budget', exact: true }).click();

    const budgetPage = new BudgetPage(this.page);
    await budgetPage.waitFor({ state: 'visible' });
    return budgetPage;
  }

  async goToSchedulesPage() {
    const settingsPage = await this.goToSettingsPage();
    await settingsPage.goToSection('Bills and repeats');

    return new SchedulesPage(this.page);
  }

  async goToRulesPage() {
    const settingsPage = await this.goToSettingsPage();
    await settingsPage.goToSection('Rules');

    return new RulesPage(this.page);
  }

  async goToPayeesPage() {
    const settingsPage = await this.goToSettingsPage();
    await settingsPage.goToSection('Payees');

    return new PayeesPage(this.page);
  }

  async goToBankSyncPage() {
    const settingsPage = await this.goToSettingsPage();
    await settingsPage.goToSection('Bank connections');

    return new BankSyncPage(this.page);
  }

  async goToSettingsPage() {
    await this.page.getByRole('link', { name: 'Settings' }).click();

    return new SettingsPage(this.page);
  }

  async createAccount(data: AccountEntry) {
    await this.page
      .getByRole('button', { name: 'Add account' })
      .first()
      .click();

    // Wait for the form heading to confirm it is fully mounted before
    // touching any fields.
    await this.page
      .getByRole('heading', { name: 'Add account' })
      .waitFor({ state: 'visible' });

    await fillReactInput(
      this.page.getByRole('textbox', { name: 'Name:' }),
      data.name,
    );
    await fillReactInput(this.page.getByLabel('Balance'), String(data.balance));

    if (data.offBudget) {
      await this.page.getByLabel('Account type').selectOption('asset');
    }

    await clickReactAriaButton(
      this.page.getByRole('button', { name: 'Create', exact: true }),
    );

    const accountPage = new AccountPage(this.page);
    await accountPage.waitFor();
    if (data.balance !== 0) {
      await accountPage.transactionTableRow.first().waitFor();
    }
    return accountPage;
  }

  async clickOnNoServer() {
    await this.page.getByRole('button', { name: 'No server' }).click();
  }

  async rightClickAccount(accountName: string) {
    await (await this.accountInSidebar(accountName)).click({ button: 'right' });
  }

  async rightClickBudgetName() {
    await this.page.getByTestId('budget-name').click({ button: 'right' });
  }
}
