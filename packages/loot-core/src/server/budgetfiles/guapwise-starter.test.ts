import * as db from '#server/db';

import { applyStarterSetup } from './guapwise-starter';

beforeEach(global.emptyDatabase());

describe('GuapWise starter setup', () => {
  test('replaces the spending categories, in order, and keeps income', async () => {
    await db.insertCategoryGroup({ id: 'in', name: 'Income', is_income: 1 });
    await db.insertCategory({ name: 'Income', cat_group: 'in', is_income: 1 });
    await db.insertCategoryGroup({ id: 'old', name: 'Usual', is_income: 0 });
    await db.insertCategory({ name: 'Bills', cat_group: 'old', is_income: 0 });

    await applyStarterSetup({
      groups: [
        { name: 'Bills', categories: ['Rent', 'Phone', 'Insurance'] },
        { name: 'Later', categories: ['Holiday'] },
      ],
      prefs: { dateFormat: 'dd/MM/yyyy', numberFormat: 'space-comma' },
    });

    const groups = await db.getCategoriesGrouped();
    expect(
      groups.map(group => [
        group.name,
        ...group.categories.map(category => category.name),
      ]),
    ).toEqual([
      ['Bills', 'Rent', 'Phone', 'Insurance'],
      ['Later', 'Holiday'],
      ['Income', 'Income'],
    ]);
    const prefs = await db.all('SELECT id, value FROM preferences ORDER BY id');
    expect(prefs).toEqual([
      { id: 'dateFormat', value: 'dd/MM/yyyy' },
      { id: 'numberFormat', value: 'space-comma' },
    ]);
  });
});
