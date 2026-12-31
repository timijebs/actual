import type { Locator, Page } from '@playwright/test';

type SettingsSection =
  | 'General'
  | 'Bills and repeats'
  | 'Payees'
  | 'Rules'
  | 'Bank connections'
  | 'Tags'
  | 'Advanced';

export class SettingsPage {
  readonly page: Page;
  readonly settings: Locator;
  readonly settingsNav: Locator;
  readonly backButton: Locator;
  readonly exportDataButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.settings = page.getByTestId('settings');
    this.settingsNav = page.getByRole('navigation', { name: 'Settings' });
    this.backButton = page.getByRole('button', { name: 'Back' });
    this.exportDataButton = this.settings.getByRole('button', {
      name: 'Export data',
    });
  }

  async waitFor(...options: Parameters<Locator['waitFor']>) {
    await this.settings.waitFor(...options);
  }

  private isNarrow() {
    const viewport = this.page.viewportSize();
    return viewport != null && viewport.width < 512;
  }

  async goToSection(name: SettingsSection) {
    const sectionLink = this.settingsNav.getByRole('link', {
      name,
      exact: true,
    });

    // Narrow layouts only show the settings nav on the settings landing page
    if (this.isNarrow() && !(await sectionLink.isVisible())) {
      await this.backButton.click();
    }

    await sectionLink.click();
  }

  async exportData() {
    await this.goToSection('General');
    await this.exportDataButton.click();
  }

  /** Not in GuapWise's own list of settings, so by its address. */
  async goToExperimental() {
    // Settings first settles by itself: on its list on a phone, on the
    // opening section on a laptop
    await this.page.waitForURL(
      this.isNarrow() ? /\/settings/ : /\/settings\/\w+/,
    );
    await this.page.evaluate(() =>
      window.__navigate?.('/settings/experimental'),
    );
  }

  async enableExperimentalFeature(featureName: string) {
    await this.goToExperimental();

    const featureCheckbox = this.page.getByRole('checkbox', {
      name: featureName,
    });
    await featureCheckbox.waitFor({ state: 'visible' });
    if (!(await featureCheckbox.isChecked())) {
      await featureCheckbox.click();
    }
  }
}
