import * as db from '#server/db';

import { repayLoanWithSavings } from './guapwise-loan';

beforeEach(global.emptyDatabase());

describe('GuapWise repay a loan with savings', () => {
  test('moves the savings of every account to the loan, spent from the category', async () => {
    await db.insertCategoryGroup({
      id: 'group',
      name: 'Savings',
      is_income: 0,
    });
    await db.insertCategory({
      id: 'moat',
      name: 'Emergency moat',
      cat_group: 'group',
      is_income: 0,
    });
    await db.insertAccount({ id: 'lep', name: 'LEP' });
    await db.insertAccount({ id: 'loan', name: 'Prêt', offbudget: 1 });
    await db.insertAccount({ id: 'fund', name: 'Fund', offbudget: 1 });
    await db.insertPayee({ name: '', transfer_acct: 'lep' });
    await db.insertPayee({ name: '', transfer_acct: 'fund' });
    await db.insertPayee({ name: '', transfer_acct: 'loan' });

    const result = await repayLoanWithSavings({
      loanId: 'loan',
      sources: [
        { accountId: 'lep', amount: 40000 },
        { accountId: 'fund', amount: 15000 },
      ],
      categoryId: 'moat',
      date: '2027-09-15',
      settings: '{"repayChoice":"savings"}',
      notes: 'Repaid with savings',
    });
    expect(result).toEqual({ ok: true });

    const rows = await db.all<{
      acct: string;
      amount: number;
      category: string | null;
    }>(
      'SELECT acct, amount, category FROM transactions WHERE tombstone = 0 ORDER BY amount',
    );
    expect(rows).toEqual([
      { acct: 'lep', amount: -40000, category: 'moat' },
      { acct: 'fund', amount: -15000, category: null },
      { acct: 'loan', amount: 15000, category: null },
      { acct: 'loan', amount: 40000, category: null },
    ]);
    const pref = await db.first<{ value: string }>(
      'SELECT value FROM preferences WHERE id = ?',
      ['guapwise-loan-loan'],
    );
    expect(pref?.value).toBe('{"repayChoice":"savings"}');
  });

  test('does nothing without an amount', async () => {
    expect(
      await repayLoanWithSavings({
        loanId: 'loan',
        sources: [{ accountId: 'lep', amount: 0 }],
        categoryId: null,
        date: '2027-09-15',
        settings: '{}',
        notes: '',
      }),
    ).toEqual({ error: 'nothing-to-repay' });
  });
});
