import type { PayeeEntity } from '@actual-app/core/types/models';

import { parseQuickAmount, readHabits, suggestPayees } from './QuickAdd';

function payee(id: string, name: string, transfer_acct?: string) {
  return { id, name, transfer_acct } as PayeeEntity;
}

describe('quick add', () => {
  it('reads amounts in cents and refuses empty or negative ones', () => {
    expect(parseQuickAmount('12.5')).toBe(1250);
    expect(parseQuickAmount('4')).toBe(400);
    expect(parseQuickAmount('')).toBeNull();
    expect(parseQuickAmount('0')).toBeNull();
    expect(parseQuickAmount('abc')).toBeNull();
  });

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
