import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { ConfigurationPage } from './page-models/configuration-page';
import type { MobileBudgetPage } from './page-models/mobile-budget-page';
import { MobileNavigation } from './page-models/mobile-navigation';

async function setBudgetAmount(page: Page, month: string, amount: number) {
  await page.evaluate(
    async ({ month, amount }) => {
      const { list } = await window.$send('get-categories');
      const category = list.find(item => !item.is_income && !item.hidden);
      if (!category) {
        throw new Error('Demo budget has no expense category');
      }
      await window.$send('budget/budget-amount', {
        category: category.id,
        month,
        amount,
      });
    },
    { month, amount },
  );
}

test.describe('Automatic budget range', () => {
  let page: Page;
  let budgetPage: MobileBudgetPage;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage({ viewport: { width: 350, height: 600 } });
    await page.goto('/');
    await new ConfigurationPage(page).createTestFile();
    budgetPage = await new MobileNavigation(page).goToBudgetPage();
  });

  test.afterEach(async () => page.close());

  test('extends after budgeting the last month and shrinks on reload', async () => {
    const selected = budgetPage.monthButton;

    async function expectLastMonth(month: string) {
      await expect(selected).toHaveAttribute('data-month', month);
      // The wheel of months ends here
      await expect(budgetPage.nextMonthButton).toBeHidden();
    }

    // The test clock is January 2017, so the default range ends 12 months later
    for (let index = 0; index < 12; index++) {
      await budgetPage.goToNextMonth();
    }
    await expectLastMonth('2018-01');

    await setBudgetAmount(page, '2018-01', 200);
    for (let index = 0; index < 3; index++) {
      await budgetPage.goToNextMonth();
    }
    await expectLastMonth('2018-04');

    // Clearing the amount keeps the range while the budget is open...
    await setBudgetAmount(page, '2018-01', 0);
    await expect(selected).toHaveAttribute('data-month', '2018-04');

    // ...and shrinks it the next time the budget loads
    await page.reload();
    await expect(selected).toHaveAttribute('data-month', '2018-01');
  });
});
