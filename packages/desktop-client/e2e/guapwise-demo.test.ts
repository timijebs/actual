import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { openApp } from './guapwise-app';
import { pressKeys } from './page-models/mobile-budget-page';

/** The guide of the demo, followed from its first word to its last. */

let page: Page;
let problems: string[] = [];

test.afterEach(async () => {
  await page?.close();
  expect(problems).toEqual([]);
});

const words = () => page.getByTestId('demo-words');
const caption = () => page.getByRole('dialog', { name: 'Show me' });
const lesson = () => page.getByTestId('demo-lesson');
const card = () => page.getByRole('region', { name: 'Demo' });

/** What they just did says why it matters, and then goes on. */
async function readLesson(text: string) {
  await expect(lesson()).toContainText(text);
  await lesson().getByRole('button', { name: 'Next' }).click();
}

async function openDemo() {
  await page.goto('/?demo');
  await expect(words()).toContainText('This budget is made up', {
    timeout: 30_000,
  });
}

test('the guide on a laptop', async ({ browser }) => {
  ({ page, problems } = await openApp(browser, 'laptop'));
  await openDemo();
  await expect(card()).toContainText(/Give the last .*37\.07.* a purpose/);
  await words().getByRole('button', { name: 'Show me' }).click();

  await page.getByRole('button', { name: 'Assign', exact: true }).click();
  await expect(caption()).toContainText('do it By hand');
  await page.getByRole('tab', { name: 'By hand' }).click();
  await page
    .getByLabel('To:')
    .selectOption({ label: await optionWith('Rainy days') });
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Assign', exact: true })
    .click();

  await readLesson('Unassigned is zero');
  await expect(caption()).toContainText('a big cost, months away');
  await page
    .locator('[data-guide="category-row"]', { hasText: 'Lisbon' })
    .first()
    .click();
  await expect(caption()).toContainText('a month, so the whole');
  await caption().getByRole('button', { name: 'Next' }).click();

  await expect(caption()).toContainText('gold button');
  await page.getByRole('button', { name: 'Add a payment' }).click();
  await expect(caption()).toContainText('Type an amount');
  await page.getByLabel('Amount').fill('14.50');
  await page
    .getByRole('group', { name: 'Suggested payees' })
    .getByRole('button')
    .first()
    .click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await readLesson('It came out of its own category');
  await expect(caption()).toContainText('Fewer dinners out');
  await page
    .getByRole('button', { name: /^Move money for .*Eating out/ })
    .click();
  await expect(caption()).toContainText('where it goes instead');
  await page.getByLabel('Move', { exact: true }).fill('5');
  await page
    .locator('[data-guide="move-form"] select')
    .selectOption({ label: await optionWith('Coffee') });
  await page.getByRole('button', { name: 'OK', exact: true }).click();

  await readLesson('A budget may change');
  await expect(caption()).toContainText('coming weeks');
  await caption().getByRole('button', { name: 'Next' }).click();
  await expect(caption()).toContainText('where your money really went');
  await caption().getByRole('button', { name: 'Next' }).click();
  await expect(words()).toContainText('That is how GuapWise works');
  await words().getByRole('button', { name: 'Start my own' }).click();
  await expect(
    page.getByRole('button', { name: 'Start a new budget' }),
  ).toBeVisible();
});

test('the guide on a phone', async ({ browser }) => {
  ({ page, problems } = await openApp(browser, 'phone'));
  await openDemo();
  await words().getByRole('button', { name: 'Show me' }).click();

  await expect(caption()).toContainText('beside Rainy days');
  await page.getByRole('button', { name: /^Rainy days: .* available/ }).click();
  const assign = page.getByRole('dialog', { name: 'Assign to 🛟 Rainy days' });
  await assign.getByRole('button', { name: /^All that is left/ }).click();
  await assign.getByRole('button', { name: 'Save', exact: true }).click();

  await readLesson('Unassigned is zero');
  await expect(caption()).toContainText('a big cost, months away');
  await page.getByRole('button', { name: 'Open Lisbon' }).click();
  await expect(caption()).toContainText('a month, so the whole');
  await caption().getByRole('button', { name: 'Next' }).click();

  await expect(caption()).toContainText('Tap +');
  await page.getByRole('button', { name: 'Add a transaction' }).click();
  const add = page.getByRole('dialog', { name: 'Add a transaction' });
  await pressKeys(add, '14.5');
  await add
    .getByRole('group', { name: 'Suggested payees' })
    .getByRole('button')
    .first()
    .click();
  await add.getByRole('button', { name: 'Save', exact: true }).click();

  await readLesson('It came out of its own category');
  await expect(caption()).toContainText('Tap Eating out');
  await page.getByRole('button', { name: 'Open Eating out' }).click();
  await expect(caption()).toContainText('where the money should go');
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await page
    .getByRole('button', { name: /Coffee/ })
    .last()
    .click();

  await readLesson('A budget may change');
  await expect(caption()).toContainText('coming weeks');
  await caption().getByRole('button', { name: 'Next' }).click();
  await expect(caption()).toContainText('where your money really went');
  await caption().getByRole('button', { name: 'Next' }).click();
  await expect(words()).toContainText('That is how GuapWise works');
});

test('the guide waits behind what was opened instead', async ({ browser }) => {
  ({ page, problems } = await openApp(browser, 'phone'));
  await openDemo();
  await words().getByRole('button', { name: 'Show me' }).click();
  await expect(caption()).toContainText('beside Rainy days');

  await page.getByRole('button', { name: 'Add a transaction' }).click();
  const add = page.getByRole('dialog', { name: 'Add a transaction' });
  await expect(add).toBeVisible();
  await expect(caption()).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(add).toBeHidden();
  await expect(caption()).toContainText('beside Rainy days');

  // Another category than the one it pointed at does just as well
  await page.getByRole('button', { name: /^Groceries: .* available/ }).click();
  await expect(caption()).toBeHidden();
  const assign = page.getByRole('dialog', { name: /Assign to .*Groceries/ });
  await assign.getByRole('button', { name: /^All that is left/ }).click();
  await assign.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(lesson()).toContainText('Unassigned is zero');
});

test('looking around alone still ticks what was done', async ({ browser }) => {
  ({ page, problems } = await openApp(browser, 'laptop'));
  await openDemo();
  await words().getByRole('button', { name: 'Let me look around' }).click();
  await expect(words()).toBeHidden();
  await card().getByRole('button', { name: 'Skip' }).click();
  await expect(card()).toContainText('Make a big cost small');
  await card().getByRole('button', { name: 'Show me' }).click();
  await caption().getByRole('button', { name: 'Stop' }).click();
  await expect(caption()).toBeHidden();
  // Stopped means stopped: nothing points itself out again
  await page.waitForTimeout(1500);
  await expect(caption()).toBeHidden();
  await expect(card()).toContainText('Make a big cost small');
});

/** The full text of the choice with these words in it, emoji and all. */
async function optionWith(text: string) {
  const option = page.locator('option', { hasText: text }).last();
  return ((await option.textContent()) ?? '').trim();
}
