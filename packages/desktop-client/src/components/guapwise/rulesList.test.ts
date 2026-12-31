import type { RuleEntity, ScheduleEntity } from '@actual-app/core/types/models';

import { arrangeRules } from './rulesList';
import type { RuleNames } from './rulesList';

const names: RuleNames = {
  payees: [
    { id: 'p-zara', name: 'Zara' },
    { id: 'p-apple', name: 'apple store' },
    { id: 'p-landlord', name: 'Landlord' },
  ],
  categories: [
    { id: 'c-clothes', name: 'Clothes' },
    { id: 'c-tech', name: 'Technology' },
  ],
  schedules: [
    { id: 's-rent', rule: 'rent', name: 'Rent', completed: false },
    { id: 's-old', rule: 'old', name: 'Old rent', completed: true },
  ].map(
    schedule =>
      ({
        ...schedule,
        next_date: '2027-01-01',
        _payee: 'p-landlord',
      }) as unknown as ScheduleEntity,
  ),
};

function rule(
  id: string,
  payee: string,
  action: RuleEntity['actions'][number],
): RuleEntity {
  return {
    id,
    stage: null,
    conditionsOp: 'and',
    conditions: [
      { field: 'amount', op: 'is', value: -100 },
      { field: 'payee', op: 'is', value: payee },
    ],
    actions: [action],
  };
}

const rules = [
  rule('zara', 'p-zara', { op: 'set', field: 'category', value: 'c-clothes' }),
  rule('rent', 'p-landlord', { op: 'link-schedule', value: 's-rent' }),
  rule('old', 'p-landlord', { op: 'link-schedule', value: 's-old' }),
  rule('apple', 'p-apple', { op: 'set', field: 'category', value: 'c-tech' }),
];

function arrange(options: Partial<Parameters<typeof arrangeRules>[2]> = {}) {
  const { rules: list, ...rest } = arrangeRules(rules, names, {
    filter: '',
    shown: null,
    order: 'name',
    ...options,
  });
  return { ids: list.map(({ id }) => id), ...rest };
}

describe('the list of rules', () => {
  it('shows your own rules from A to Z, without the finished bills', () => {
    expect(arrange()).toEqual({
      ids: ['apple', 'zara'],
      shown: 'own',
      counts: { own: 2, bills: 1 },
      hasBills: true,
    });
  });

  it('keeps the order they run in when asked', () => {
    expect(arrange({ order: 'run' }).ids).toEqual(['zara', 'apple']);
  });

  it('searches payees, categories and the names of bills', () => {
    expect(arrange({ filter: 'APPLE' }).ids).toEqual(['apple']);
    expect(arrange({ filter: 'clothes' }).ids).toEqual(['zara']);
    expect(arrange({ filter: 'nothing like it' }).ids).toEqual([]);
  });

  it('goes to the bills when only a bill is found', () => {
    expect(arrange({ filter: 'rent' })).toMatchObject({
      ids: ['rent'],
      shown: 'bills',
    });
    // Unless your own rules were chosen
    expect(arrange({ filter: 'rent', shown: 'own' })).toMatchObject({
      ids: [],
      shown: 'own',
      counts: { own: 0, bills: 1 },
    });
  });
});
