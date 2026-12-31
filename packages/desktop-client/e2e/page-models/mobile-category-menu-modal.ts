import type { Locator, Page } from '@playwright/test';

import { EditNotesModal } from './mobile-edit-notes-modal';

export class CategoryMenuModal {
  readonly page: Page;
  readonly locator: Locator;
  readonly heading: Locator;
  readonly editNotesButton: Locator;
  readonly deleteButton: Locator;

  constructor(locator: Locator) {
    this.locator = locator;
    this.page = locator.page();

    this.heading = locator.getByRole('heading').first();
    this.editNotesButton = locator.getByRole('button', { name: 'Edit notes' });
    this.deleteButton = locator.getByRole('button', {
      name: 'Delete',
      exact: true,
    });
  }

  async close() {
    await this.page.keyboard.press('Escape');
  }

  async editNotes() {
    await this.editNotesButton.click();

    return new EditNotesModal(
      this.page.getByRole('dialog', {
        name: 'Modal dialog',
      }),
    );
  }

  async delete() {
    await this.locator
      .getByRole('button', { name: 'Rename, hide or delete' })
      .click();
    await this.deleteButton.click();
  }
}
