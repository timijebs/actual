import {
  keptSummary,
  movedAndStillThere,
  onlyCategoryFor,
  readAccountIds,
  serializeAccountIds,
  usualAccountFor,
} from './usualAccounts';

const PREF = 'guapwise-category-accounts-';

describe('category accounts', () => {
  test('reads and writes lists of account ids', () => {
    expect(readAccountIds(undefined)).toEqual([]);
    expect(readAccountIds('')).toEqual([]);
    expect(readAccountIds('not json')).toEqual([]);
    expect(readAccountIds('["a","b","a",3]')).toEqual(['a', 'b']);
    expect(serializeAccountIds([])).toBe('');
    expect(serializeAccountIds(['a', 'a', 'b'])).toBe('["a","b"]');
  });

  test('picks the first open budget account for a new transaction', () => {
    const accounts = [
      { id: 'closed', closed: 1 as const, offbudget: 0 as const },
      { id: 'bamboo', closed: 0 as const, offbudget: 1 as const },
      { id: 'lcl', closed: 0 as const, offbudget: 0 as const },
    ];
    const prefs = { [`${PREF}food`]: '["closed","bamboo","lcl"]' };
    expect(usualAccountFor('food', prefs, accounts)).toBe('lcl');
    expect(usualAccountFor('other', prefs, accounts)).toBeNull();
  });

  test('fills a category from an account only when one category names it', () => {
    const prefs = {
      [`${PREF}food`]: '["lcl"]',
      [`${PREF}fun`]: '["lcl","revolut"]',
      [`${PREF}invest`]: '["bamboo"]',
      'guapwise-target-food': '["lcl"]',
    };
    expect(onlyCategoryFor('lcl', prefs)).toBeNull();
    expect(onlyCategoryFor('revolut', prefs)).toBe('fun');
    expect(onlyCategoryFor('bamboo', prefs)).toBe('invest');
    expect(onlyCategoryFor('bamboo', prefs, id => id !== 'invest')).toBeNull();
  });

  test('works out what is still to move into kept accounts', () => {
    // 20 still waiting in the category, 1,180 already moved and held.
    expect(
      keptSummary({ available: 2000, moved: 118000, balances: [70000, 48000] }),
    ).toEqual({ setAside: 120000, held: 118000, gap: 2000 });
    // Growth: the accounts hold more than was put in.
    expect(
      keptSummary({ available: 0, moved: 100000, balances: [110000] }).gap,
    ).toBe(-10000);
  });

  test('money that repaid a loan is no longer set aside', () => {
    const moved = [
      { date: '2027-03-01', amount: 20000 },
      { date: '2027-01-01', amount: 100000 },
    ];
    expect(movedAndStillThere(moved, [])).toBe(120000);
    expect(
      movedAndStillThere(moved, [{ date: '2027-03-01', amount: 50000 }]),
    ).toBe(70000);
    // The account held more than the category had put in: that part was not
    // the category's, and what it moves in later counts in full.
    expect(
      movedAndStillThere(moved, [{ date: '2027-02-01', amount: 150000 }]),
    ).toBe(20000);
  });
});
