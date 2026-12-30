import { setBudget } from '#server/budget/actions';
import * as budget from '#server/budget/base';
import { getCategoryTargets } from '#server/budget/guapwise-auto-assign';
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { runMutator } from '#server/mutators';
import * as sheet from '#server/sheet';
import { batchUpdateTransactions } from '#server/transactions';
import { loadRules } from '#server/transactions/transaction-rules';
import type { AiAccess, AiChange, AiToolName } from '#shared/guapwise-ai';
import { targetForMonth } from '#shared/guapwise-targets';
import * as monthUtils from '#shared/months';

import { runAiTool, undoAiChange } from './guapwise-ai-tools';

const month = monthUtils.currentMonth();
const today = monthUtils.currentDay();
const yesterday = monthUtils.subDays(today, 1);

const CHANGE: AiAccess = {
  permission: 'change',
  hiddenAccounts: [],
  rules: '',
};

let ids: Record<
  | 'bank'
  | 'secret'
  | 'loan'
  | 'groceries'
  | 'household'
  | 'debt'
  | 'salary'
  | 'shop',
  string
>;

async function setup() {
  await sheet.loadSpreadsheet(db);
  await runMutator(async () => {
    const incomeGroup = await db.insertCategoryGroup({
      name: 'Income',
      is_income: 1,
    });
    const income = await db.insertCategory({
      name: 'Salary',
      cat_group: incomeGroup,
      is_income: 1,
    });
    const group = await db.insertCategoryGroup({ name: 'Needs' });
    const category = (name: string) =>
      db.insertCategory({ name, cat_group: group });
    const account = async (name: string, offbudget: 0 | 1 = 0) => {
      const id = await db.insertAccount({ name, offbudget });
      await db.insertPayee({ name: '', transfer_acct: id });
      return id;
    };
    ids = {
      bank: await account('LCL'),
      secret: await account('Secret savings'),
      loan: await account('Student loan', 1),
      groceries: await category('🛒 Groceries'),
      household: await category('🧽 Household'),
      debt: await category('Debt'),
      salary: income,
      shop: await db.insertPayee({ name: 'Carrefour' }),
    };
    await db.insertTransaction({
      id: 'pay',
      account: ids.bank,
      amount: 100000,
      category: income,
      date: today,
    });
    await db.insertTransaction({
      id: 'food',
      account: ids.bank,
      amount: -5000,
      payee: ids.shop,
      date: yesterday,
      imported_payee: 'CB CARREFOUR 1234',
    });
    await db.insertTransaction({
      id: 'hush',
      account: ids.secret,
      amount: -700,
      payee: ids.shop,
      date: yesterday,
    });
  });
  await budget.createAllBudgets();
  await runMutator(() =>
    setBudget({ category: ids.groceries, month, amount: 30000 }),
  );
  await sheet.waitOnSpreadsheet();
}

beforeEach(async () => {
  await global.emptyDatabase()();
  await loadMappings();
  await loadRules();
  await setup();
});

async function call(
  name: AiToolName,
  args: object = {},
  access: AiAccess = CHANGE,
) {
  const { result, change } = await runAiTool(name, args, access);
  // Exactly what the AI and the list of changes get
  return {
    result: JSON.parse(JSON.stringify(result)),
    change: JSON.parse(JSON.stringify(change)) as AiChange,
  };
}

function cell(name: string, forMonth = month) {
  return sheet.getCellValue(monthUtils.sheetForMonth(forMonth), name);
}

/** Everything a change can touch that is still there. */
async function everything() {
  return {
    transactions: await db.all(
      `SELECT id, is_parent, is_child, parent_id, account, category, amount,
         payee, notes, date, cleared, transfer_id
       FROM v_transactions_internal_alive ORDER BY id`,
    ),
    payees: await db.all('SELECT id, name FROM payees WHERE tombstone = 0'),
    budgets: await db.all(
      'SELECT id, amount FROM zero_budgets WHERE amount != 0 ORDER BY id',
    ),
    notes: await db.all('SELECT id, note FROM notes WHERE note IS NOT NULL'),
  };
}

describe('looking', () => {
  it('gives an overview with the money rules', async () => {
    const { result, change } = await call(
      'get_overview',
      {},
      { permission: 'look', hiddenAccounts: [], rules: 'Never skip rent.' },
    );
    expect(change).toBeNull();
    expect(result).toMatchObject({
      money_rules: 'Never skip rent.',
      permission: 'only look',
      transactions_without_category: 2,
      unassigned_now: 700,
      this_month: { month, assigned: 300 },
    });
  });

  it('finds transactions by words, size and missing category', async () => {
    const find = async (args: object) =>
      (await call('list_transactions', args)).result.transactions.map(
        (each: { id: string }) => each.id,
      );
    expect(await find({ search: 'carrefour 1234' })).toEqual(['food']);
    expect(await find({ min_amount: 60 })).toEqual(['pay']);
    expect((await find({ needs_category: true })).sort()).toEqual([
      'food',
      'hush',
    ]);
    expect(
      (await call('list_transactions', { limit: 1 })).result,
    ).toMatchObject({ total: 3, next_offset: 1 });
  });

  it('adds up spending', async () => {
    const { result } = await call('get_spending', {
      from: yesterday,
      to: today,
      by: 'payee',
    });
    expect(result).toMatchObject({ total_spent: -57, total_income: 1000 });
    expect(result.rows[0]).toEqual({
      name: 'Carrefour',
      spent: -57,
      transactions: 2,
    });
  });

  it('never shows a hidden account', async () => {
    await runMutator(async () => {
      const transferPayee = await db.first<{ id: string }>(
        'SELECT id FROM payees WHERE transfer_acct = ?',
        [ids.secret],
      );
      await batchUpdateTransactions({
        added: [
          {
            id: 'to-secret',
            account: ids.bank,
            amount: -2500,
            payee: transferPayee?.id,
            date: today,
          },
        ],
      });
    });
    const access: AiAccess = { ...CHANGE, hiddenAccounts: [ids.secret] };
    for (const [tool, args] of [
      ['get_overview', {}],
      ['list_accounts', {}],
      ['list_transactions', {}],
      ['get_spending', { from: yesterday, to: today, by: 'payee' }],
      ['list_bills', {}],
      ['get_outlook', {}],
    ] as Array<[AiToolName, object]>) {
      const text = JSON.stringify((await call(tool, args, access)).result);
      expect(text).not.toContain('Secret');
      expect(text).not.toContain(ids.secret);
      expect(text).not.toContain('hush');
    }
    const { result } = await call(
      'list_transactions',
      { search: 'secret' },
      access,
    );
    expect(result.total).toBe(0);
    await expect(
      call(
        'update_transactions',
        { transactions: [{ id: 'hush', notes: 'x' }] },
        access,
      ),
    ).rejects.toThrow('does not exist');
    await expect(
      call(
        'add_transactions',
        {
          transactions: [
            { account: 'Secret savings', date: today, amount: -1 },
          ],
        },
        access,
      ),
    ).rejects.toThrow('No accounts found');
    await expect(
      call('list_transactions', { account: 'nope' }, access),
    ).rejects.not.toThrow('Secret');
  });
});

describe('permission and arguments', () => {
  it('refuses changes when it may only look', async () => {
    const before = await everything();
    await expect(
      call(
        'assign_money',
        { month, how: 'set', categories: [{ category: 'Debt', amount: 1 }] },
        { ...CHANGE, permission: 'look' },
      ),
    ).rejects.toThrow('can only look');
    expect(await everything()).toEqual(before);
  });

  it('explains wrong arguments', async () => {
    await expect(
      call('get_budget_month', { month: '2026-13' }),
    ).rejects.toThrow('arguments.month');
    await expect(
      call('list_transactions', { from: '2026-02-30' }),
    ).rejects.toThrow('real date');
    await expect(call('list_bills', { weeks: 2 })).rejects.toThrow('not known');
    await expect(call('get_spending', { from: today })).rejects.toThrow(
      'to is missing',
    );
  });
});

describe('split transactions', () => {
  const splits = [
    { amount: -30.5, category: 'groceries' },
    { amount: -12, category: 'Household', notes: 'Soap' },
    { amount: -7.5, category: '🛒 Groceries' },
  ];

  it('adds one, and undoes it', async () => {
    const before = await everything();
    const { result, change } = await call('add_transactions', {
      transactions: [
        {
          account: 'lcl',
          date: today,
          amount: -50,
          payee: 'Leclerc',
          splits,
        },
      ],
      allow_duplicates: true,
    });
    expect(change.summary).toBe(
      'Added Leclerc, -50.00, to LCL, split over 🛒 Groceries, 🧽 Household',
    );
    expect(result.transactions).toMatchObject([
      {
        payee: 'Leclerc',
        amount: -50,
        splits: [
          { amount: -30.5, category: '🛒 Groceries' },
          { amount: -12, category: '🧽 Household', notes: 'Soap' },
          { amount: -7.5, category: '🛒 Groceries' },
        ],
      },
    ]);
    expect(cell(`sum-amount-${ids.groceries}`)).toBe(-3800);
    expect(cell(`sum-amount-${ids.household}`)).toBe(-1200);

    expect(await undoAiChange(change.cells)).toEqual({ kept: 0 });
    expect(await everything()).toEqual(before);
    expect(cell(`sum-amount-${ids.household}`)).toBe(0);
  });

  it('splits an existing one, splits it again, and undoes both', async () => {
    const before = await everything();
    const first = await call('update_transactions', {
      transactions: [{ id: 'food', splits }],
    });
    expect(first.result.transactions).toHaveLength(1);
    expect(first.result.transactions[0].splits).toHaveLength(3);
    const split = await everything();

    const second = await call('update_transactions', {
      transactions: [
        {
          id: 'food',
          splits: [
            { amount: -45, category: 'Household' },
            { amount: -5, category: 'Debt' },
          ],
        },
      ],
    });
    expect(second.result.transactions[0].splits).toHaveLength(2);
    expect(await undoAiChange(second.change.cells)).toEqual({ kept: 0 });
    expect(await everything()).toEqual(split);
    expect(await undoAiChange(first.change.cells)).toEqual({ kept: 0 });
    expect(await everything()).toEqual(before);
  });

  it('gives lines their own category', async () => {
    const { result } = await call('update_transactions', {
      transactions: [
        { id: 'food', splits: splits.map(({ amount }) => ({ amount })) },
      ],
    });
    const [a, b] = result.transactions[0].splits;
    const sorted = await call('update_transactions', {
      transactions: [
        { id: a.id, category: 'Debt' },
        { id: b.id, category: 'Household' },
      ],
    });
    expect(sorted.result.transactions).toHaveLength(1);
    expect(sorted.result.transactions[0].splits).toMatchObject([
      { category: 'Debt' },
      { category: '🧽 Household' },
      { needs_category: true },
    ]);
  });

  it('must add up', async () => {
    const before = await everything();
    await expect(
      call('update_transactions', {
        transactions: [
          { id: 'pay', notes: 'fine' },
          { id: 'food', splits: splits.slice(0, 2) },
        ],
      }),
    ).rejects.toThrow('-7.5 is missing');
    expect(await everything()).toEqual(before);
  });
});

describe('transactions', () => {
  it('sorts several at once and undoes only what was not edited since', async () => {
    const { change } = await call('update_transactions', {
      transactions: [
        { id: 'food', category: 'Groceries' },
        { id: 'hush', category: 'Household' },
      ],
    });
    expect(change.summary).toBe('Sorted 2 transactions');
    await runMutator(() =>
      batchUpdateTransactions({
        updated: [{ id: 'hush', category: ids.debt }],
      }),
    );
    expect(await undoAiChange(change.cells)).toEqual({ kept: 1 });
    const { result } = await call('list_transactions', { search: 'carrefour' });
    expect(
      result.transactions.map((each: { category?: string }) => each.category),
    ).toEqual(expect.arrayContaining([undefined, 'Debt']));
  });

  it('refuses a purchase that is already there', async () => {
    const transactions = [{ account: 'LCL', date: today, amount: -50 }];
    await expect(call('add_transactions', { transactions })).rejects.toThrow(
      'already there',
    );
    await call('add_transactions', { transactions, allow_duplicates: true });
  });

  it('adds both sides of a transfer, and takes both away', async () => {
    const before = await everything();
    const { result, change } = await call('add_transactions', {
      transactions: [
        {
          account: 'LCL',
          date: today,
          amount: -120,
          transfer_to: 'Student loan',
          category: 'Debt',
        },
      ],
    });
    expect(result.transactions).toMatchObject([
      { payee: 'Transfer: Student loan', category: 'Debt' },
    ]);
    const { result: other } = await call('list_transactions', {
      account: 'Student loan',
    });
    expect(other.transactions).toMatchObject([
      { payee: 'Transfer: LCL', amount: 120 },
    ]);
    await undoAiChange(change.cells);
    expect(await everything()).toEqual(before);
  });

  it('keeps a new payee that something else uses by now', async () => {
    const { change } = await call('add_transactions', {
      transactions: [
        { account: 'LCL', date: today, amount: -3, payee: 'Bakery' },
      ],
    });
    const bakery = await db.getPayeeByName('bakery');
    await runMutator(() =>
      batchUpdateTransactions({
        updated: [{ id: 'food', payee: bakery?.id }],
      }),
    );
    await undoAiChange(change.cells);
    expect(await db.getPayeeByName('bakery')).toBeTruthy();
  });

  it('refuses the future', async () => {
    await expect(
      call('add_transactions', {
        transactions: [
          {
            account: 'LCL',
            date: monthUtils.addDays(today, 9),
            amount: 900,
          },
        ],
      }),
    ).rejects.toThrow('future');
  });
});

describe('budget', () => {
  it('assigns, and undo keeps what was assigned since', async () => {
    const { result, change } = await call('assign_money', {
      month,
      how: 'add',
      categories: [{ category: 'Groceries', amount: 25.5 }],
    });
    expect(result).toMatchObject({
      unassigned_now: 674.5,
      categories: [{ assigned: 325.5 }],
    });
    await runMutator(() =>
      setBudget({ category: ids.groceries, month, amount: 40000 }),
    );
    await undoAiChange(change.cells);
    expect(cell(`budget-${ids.groceries}`)).toBe(40000 - 2550);
  });

  it('warns when more is assigned than there is', async () => {
    const { result } = await call('assign_money', {
      month,
      how: 'set',
      categories: [{ category: 'Debt', amount: 5000 }],
    });
    expect(result.unassigned_now).toBe(-4300);
    expect(result.warning).toBeTruthy();
  });

  it('counts unassigned like the Budget screen: over every month', async () => {
    // Overspending costs money once its month is over, assigning at once
    await call('add_transactions', {
      transactions: [
        { account: 'LCL', date: today, amount: -900, category: 'Groceries' },
      ],
    });
    expect((await call('get_overview')).result.unassigned_now).toBe(700);
    const { result } = await call('assign_money', {
      month: monthUtils.addMonths(month, 1),
      how: 'add',
      categories: [{ category: 'Debt', amount: 650 }],
    });
    expect(result.unassigned_now).toBe(50);
    await expect(
      call('move_money', { month, from: 'unassigned', to: 'Debt', amount: 60 }),
    ).rejects.toThrow('Only 50.00 is available in Unassigned');
  });

  it('moves money that is there, and only that', async () => {
    const before = await everything();
    const { change } = await call('move_money', {
      month,
      from: 'Groceries',
      to: 'Household',
      amount: 20,
    });
    expect(cell(`leftover-${ids.household}`)).toBe(2000);
    await expect(
      call('move_money', {
        month,
        from: 'Household',
        to: 'unassigned',
        amount: 20.01,
      }),
    ).rejects.toThrow('Only 20.00 is available');
    await undoAiChange(change.cells);
    expect((await everything()).budgets).toEqual(before.budgets);
    await call('move_money', {
      month,
      from: 'Unassigned',
      to: 'Debt',
      amount: 700,
    });
    expect(cell('to-budget')).toBe(0);
  });

  it('will not assign to income', async () => {
    await expect(
      call('move_money', {
        month,
        from: 'unassigned',
        to: 'Salary',
        amount: 1,
      }),
    ).rejects.toThrow('income');
  });

  it('sets, replaces and removes a target', async () => {
    const first = await call('set_target', {
      category: 'Groceries',
      amount: 350,
      frequency: 'monthly',
    });
    expect(first.result.target).toMatchObject({
      amount: 350,
      frequency: 'monthly',
      behaviour: 'set_aside',
    });
    const { result } = await call('get_budget_month', { month });
    expect(result.groups[0].categories).toContainEqual(
      expect.objectContaining({
        id: ids.groceries,
        target: expect.objectContaining({ amount: 350 }),
        still_needs: 50,
      }),
    );
    await call('set_target', {
      category: 'Groceries',
      amount: 1200,
      frequency: 'by_date',
      behaviour: 'balance',
      due: `${monthUtils.addMonths(month, 11)}-15`,
    });
    const targets = await getCategoryTargets(ids.groceries);
    expect(targets).toHaveLength(1);
    expect(targetForMonth(targets, month)).toMatchObject({
      cadence: 'custom',
      mode: 'balance',
      amount: 120000,
    });
    const removed = await call('set_target', {
      category: 'Groceries',
      remove: true,
    });
    expect(await getCategoryTargets(ids.groceries)).toEqual([]);
    await undoAiChange(removed.change.cells);
    expect(await getCategoryTargets(ids.groceries)).toHaveLength(1);
    await undoAiChange(first.change.cells);
  });
});
