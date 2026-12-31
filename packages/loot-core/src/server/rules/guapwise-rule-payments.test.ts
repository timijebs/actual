import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { runMutator } from '#server/mutators';
import { app as payeesApp } from '#server/payees/app';
import { app } from '#server/rules/app';
import {
  getRules,
  loadRules,
  resetState,
} from '#server/transactions/transaction-rules';
import { clearUndo, undo } from '#server/undo';
import type { RuleEntity } from '#types/models';

let shop: string;
let shopLong: string;

async function category(id: string) {
  return (await db.getTransaction(id))?.category ?? null;
}

async function payee(id: string) {
  return (await db.getTransaction(id))?.payee ?? null;
}

function payeeRule(set: string): Omit<RuleEntity, 'id'> {
  return {
    stage: null,
    conditionsOp: 'and',
    conditions: [{ field: 'payee', op: 'is', value: shop, type: 'id' }],
    actions: [{ op: 'set', field: 'category', value: set, type: 'id' }],
  };
}

beforeEach(async () => {
  await global.emptyDatabase()();
  resetState();
  await loadMappings();
  await loadRules();
  clearUndo();

  await db.insertAccount({ id: 'main', name: 'Main' });
  await db.insertAccount({ id: 'saving', name: 'Saving', offbudget: 1 });
  await db.insertCategoryGroup({ id: 'group', name: 'Group' });
  for (const id of ['food', 'fun']) {
    await db.insertCategory({ id, name: id, cat_group: 'group' });
  }
  shop = await db.insertPayee({ name: 'Shop' });
  shopLong = await db.insertPayee({ name: 'Carte Shop Tlse' });

  const base = { account: 'main', payee: shop, amount: -500 };
  const rows = [
    { ...base, id: 'none', date: '2026-12-01' },
    { ...base, id: 'fun', date: '2026-12-02', category: 'fun' },
    { ...base, id: 'food', date: '2026-12-03', category: 'food' },
    { ...base, id: 'tracked', date: '2026-12-04', account: 'saving' },
    { ...base, id: 'whole', date: '2026-12-05', is_parent: true },
    {
      ...base,
      id: 'part',
      date: '2026-12-05',
      is_child: true,
      parent_id: 'whole',
    },
    {
      ...base,
      id: 'file',
      date: '2026-12-06',
      payee: shopLong,
      imported_payee: 'CARTE SHOP TLSE',
      category: 'food',
    },
  ];
  for (const row of rows) {
    await db.insertTransaction(row);
  }
});

const save = (
  args: Parameters<(typeof app.handlers)['guapwise/rule-save']>[0],
) =>
  runMutator(() => app.handlers['guapwise/rule-save'](args), {
    undoTag: 'save',
  });

describe('a plain rule and the payments already there', () => {
  test('counts what fits and what would change', async () => {
    const found = await app.handlers['guapwise/rule-payments']({
      rule: payeeRule('food'),
    });
    // A split payment counts once; a tracking account takes no category
    expect(found).toMatchObject({ total: 5, different: 3, empty: 2 });
    expect(found.latest[0].id).toBe('part');
  });

  test('changes nothing unless asked', async () => {
    const result = await save({ rule: payeeRule('food') });
    expect(result).toMatchObject({ changed: 0 });
    expect(await category('none')).toBeNull();
    expect(getRules()).toHaveLength(1);
  });

  test('fills only the empty ones', async () => {
    await save({ rule: payeeRule('food'), reach: 'empty' });
    expect(await category('none')).toBe('food');
    expect(await category('part')).toBe('food');
    expect(await category('fun')).toBe('fun');
    expect(await category('tracked')).toBeNull();
    expect(await category('whole')).toBeNull();
  });

  test('one undo takes back the rule, the payments and what it replaced', async () => {
    const first = await save({ rule: payeeRule('fun') });
    if ('error' in first) throw new Error('not saved');
    await save({
      rule: payeeRule('food'),
      replaces: [first.rule.id],
      reach: 'all',
    });
    expect(await category('fun')).toBe('food');
    expect(getRules().map(rule => rule.serialize().actions[0])).toMatchObject([
      { value: 'food' },
    ]);

    await undo();
    expect(await category('fun')).toBe('fun');
    expect(await category('none')).toBeNull();
    expect(getRules().map(rule => rule.serialize().actions[0])).toMatchObject([
      { value: 'fun' },
    ]);
  });

  test('gives past payments a tidy name, but never makes transfers', async () => {
    const rename = (value: string): Omit<RuleEntity, 'id'> => ({
      stage: null,
      conditionsOp: 'and',
      conditions: [
        {
          field: 'imported_payee',
          op: 'contains',
          value: 'shop',
          type: 'string',
        },
      ],
      actions: [{ op: 'set', field: 'payee', value, type: 'id' }],
    });
    await save({ rule: rename(shop), reach: 'all' });
    expect(await payee('file')).toBe(shop);
    expect(await category('file')).toBe('food');

    const transfer = await db.insertPayee({
      name: '',
      transfer_acct: 'saving',
    });
    const result = await save({ rule: rename(transfer), reach: 'all' });
    expect(result).toMatchObject({ changed: 0 });
    expect(await payee('file')).toBe(shop);
  });

  test('refuses a rule that says nothing', async () => {
    const result = await save({
      rule: {
        ...payeeRule('food'),
        conditions: [{ field: 'imported_payee', op: 'contains', value: '' }],
      },
    });
    expect(result).toHaveProperty('error');
    expect(getRules()).toHaveLength(0);
  });
});

describe('merging payees', () => {
  test('tells how often each name is used and which the bank writes', async () => {
    const infos = await payeesApp.handlers['guapwise/payees-merge-info']({
      ids: [shop, shopLong],
    });
    expect(infos).toEqual([
      { id: shop, name: 'Shop', payments: 5, isBankName: false },
      { id: shopLong, name: 'Carte Shop Tlse', payments: 1, isBankName: true },
    ]);
  });

  test('remembers the name for later files, and undoes it all at once', async () => {
    await runMutator(
      () =>
        payeesApp.handlers['payees-merge']({
          targetId: shop,
          mergeIds: [shopLong],
          rememberNames: true,
        }),
      { undoTag: 'merge' },
    );
    expect(await payee('file')).toBe(shop);
    expect(getRules().map(rule => rule.serialize())).toMatchObject([
      {
        stage: 'pre',
        conditions: [{ field: 'imported_payee', value: ['Carte Shop Tlse'] }],
        actions: [{ field: 'payee', value: shop }],
      },
    ]);

    await undo();
    expect(await payee('file')).toBe(shopLong);
    expect(getRules()).toHaveLength(0);
  });

  test('makes no rule when nobody asked', async () => {
    await payeesApp.handlers['payees-merge']({
      targetId: shop,
      mergeIds: [shopLong],
    });
    expect(getRules()).toHaveLength(0);
  });
});
