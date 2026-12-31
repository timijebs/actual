import type { TransactionEntity } from '@actual-app/core/types/models';

import { ruleFromPayment } from './ruleFromPayment';

const payment: TransactionEntity = {
  id: 'a',
  account: 'acc',
  date: '2026-12-31',
  amount: -1530,
  payee: 'monoprix',
  category: 'food',
  imported_payee: 'CARTE 03/12 MONOPRIX 1503 CB*9846',
};

describe('a rule from a payment', () => {
  it('is for the payee, with any amount', () => {
    const { rule, hints } = ruleFromPayment([payment]);
    expect(rule.conditions).toEqual([
      { field: 'payee', op: 'is', value: 'monoprix', type: 'id' },
    ]);
    expect(rule.actions).toEqual([
      { op: 'set', field: 'category', value: 'food', type: 'id' },
    ]);
    expect(hints).toEqual({ text: 'Monoprix', amount: -1530 });
  });

  it("looks at the bank's text when there is no payee", () => {
    const { rule } = ruleFromPayment([{ ...payment, payee: null }]);
    expect(rule.conditions[0]).toMatchObject({
      field: 'imported_payee',
      op: 'is',
      value: payment.imported_payee,
    });
  });

  it('splits the way the payment is split', () => {
    const { rule } = ruleFromPayment([
      payment,
      { ...payment, id: 'b', parent_id: 'a', amount: -1000, category: 'food' },
      { ...payment, id: 'c', parent_id: 'a', amount: -530, category: 'home' },
    ]);
    expect(rule.actions).toHaveLength(4);
    expect(rule.actions[2]).toMatchObject({
      op: 'set-split-amount',
      value: -530,
      options: { splitIndex: 2 },
    });
    expect(rule.actions[3]).toMatchObject({ value: 'home' });
  });
});
