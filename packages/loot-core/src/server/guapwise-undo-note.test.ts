import * as db from './db';
import { loadMappings } from './db/mappings';
import { describeUndo } from './guapwise-undo-note';

beforeEach(async () => {
  await global.emptyDatabase()();
  await loadMappings();
  await db.insertCategoryGroup({ id: 'group', name: 'Group' });
  await db.insertCategory({ id: 'food', name: 'Food', cat_group: 'group' });
  await db.insertAccount({ id: 'lcl', name: 'LCL' });
});

describe('describeUndo', () => {
  it('names the entry, or counts them', async () => {
    const payee = await db.insertPayee({ name: 'Auchan' });
    const ids = [];
    for (const amount of [-1200, -300]) {
      ids.push(
        await db.insertTransaction({
          account: 'lcl',
          amount,
          payee,
          date: '2026-12-01',
        }),
      );
    }
    const change = (row: string) => ({ dataset: 'transactions', row });
    expect(await describeUndo([change(ids[0]), change(ids[0])])).toEqual({
      kind: 'transaction',
      payee: 'Auchan',
      amount: -1200,
    });
    expect(await describeUndo(ids.map(change))).toEqual({
      kind: 'transactions',
      number: 2,
    });
  });

  it('gives the assigned amount as it is now', async () => {
    await db.insert('zero_budgets', {
      id: '202612-food',
      month: 202612,
      category: 'food',
      amount: 5000,
    });
    expect(
      await describeUndo([{ dataset: 'zero_budgets', row: '202612-food' }]),
    ).toEqual({
      kind: 'assigned',
      category: 'Food',
      month: '2026-12',
      amount: 5000,
    });
  });

  it('names other changes by their kind, and says nothing when unsure', async () => {
    expect(await describeUndo([{ dataset: 'notes', row: 'x' }])).toEqual({
      kind: 'note',
    });
    expect(await describeUndo([{ dataset: 'something', row: 'x' }])).toBe(null);
  });
});
