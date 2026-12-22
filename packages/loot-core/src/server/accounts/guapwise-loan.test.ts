import * as db from '#server/db';

import { repayLoanWithSavings } from './guapwise-loan';

beforeEach(global.emptyDatabase());

describe('GuapWise repay a loan with savings', () => {
  test('moves the savings to the loan, spent from the savings category', async () => {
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
    await db.insertPayee({ name: '', transfer_acct: 'lep' });
    await db.insertPayee({ name: '', transfer_acct: 'loan' });

    const result = await repayLoanWithSavings({
      loanId: 'loan',
      fromAccountId: 'lep',
      categoryId: 'moat',
      amount: 55000,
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
      { acct: 'lep', amount: -55000, category: 'moat' },
      { acct: 'loan', amount: 55000, category: null },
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
        fromAccountId: 'lep',
        categoryId: null,
        amount: 0,
        date: '2027-09-15',
        settings: '{}',
        notes: '',
      }),
    ).toEqual({ error: 'nothing-to-repay' });
  });
});
