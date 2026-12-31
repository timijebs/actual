import * as db from '#server/db';

import { cachedForPlan, clearPlanCache } from './guapwise-plan-cache';

beforeEach(async () => {
  await global.emptyDatabase()();
  await db.insertCategoryGroup({ id: 'group', name: 'Group' });
  await db.insertCategory({ id: 'food', name: 'Food', cat_group: 'group' });
  await db.insertAccount({ id: 'one', name: 'One' });
  clearPlanCache();
});

describe('cachedForPlan', () => {
  it('works an answer out once, however often it is asked for', async () => {
    const work = vi.fn(async () => 'bills');
    expect(
      await Promise.all([
        cachedForPlan('bills', work),
        cachedForPlan('bills', work),
      ]),
    ).toEqual(['bills', 'bills']);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('keeps it when money is assigned, not when anything else changes', async () => {
    const work = vi.fn(async () => 'bills');
    await cachedForPlan('bills', work);
    await db.insert('zero_budgets', {
      id: '202612-food',
      month: 202612,
      category: 'food',
      amount: 500,
    });
    await cachedForPlan('bills', work);
    expect(work).toHaveBeenCalledTimes(1);

    await db.insertTransaction({
      id: 'a',
      account: 'one',
      date: '2026-12-28',
      amount: -500,
    });
    await cachedForPlan('bills', work);
    expect(work).toHaveBeenCalledTimes(2);
  });

  it('forgets an answer that failed', async () => {
    const work = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('busy'))
      .mockResolvedValue('bills');
    await expect(cachedForPlan('bills', work)).rejects.toThrow('busy');
    expect(await cachedForPlan('bills', work)).toBe('bills');
  });
});
