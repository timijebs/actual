import type { PayeeEntity } from '@actual-app/core/types/models';

import { readHabits, suggestPayees } from './payeeHabits';

function payee(id: string, name: string, transfer_acct?: string) {
  return { id, name, transfer_acct } as PayeeEntity;
}

describe('what a payee was last used with', () => {
  it("keeps each payee's latest category and account", () => {
    const habits = readHabits([
      { payee: 'p1', category: 'food', account: 'lcl' },
      { payee: 'p2', category: 'fun', account: 'rev' },
      { payee: 'p1', category: 'old', account: 'cash' },
      { payee: null, category: null, account: 'lcl' },
    ]);
    expect([...habits.keys()]).toEqual(['p1', 'p2']);
    expect(habits.get('p1')).toEqual({ category: 'food', account: 'lcl' });
  });

  it('offers recent payees first, then matches that start with the text', () => {
    const payees = [
      payee('a', 'Lidl'),
      payee('b', 'Carrefour'),
      payee('c', 'Pub Lidl corner'),
      payee('t', 'Transfer: LCL', 'lcl'),
    ];
    expect(suggestPayees(payees, ['b', 'a', 't'], '').map(p => p.id)).toEqual([
      'b',
      'a',
    ]);
    expect(suggestPayees(payees, ['c', 'a'], 'lid').map(p => p.id)).toEqual([
      'a',
      'c',
    ]);
    expect(suggestPayees(payees, [], 'transfer')).toEqual([]);
  });
});
