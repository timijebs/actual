import type { NewRuleEntity, RuleEntity } from '#types/models';

import {
  findRivalRules,
  fromSimpleRule,
  isSimpleRuleComplete,
  takeOverRivals,
  toSimpleRule,
} from './guapwise-simple-rules';
import type { SimpleRule } from './guapwise-simple-rules';

function rule(changes: Partial<RuleEntity>): RuleEntity {
  return {
    id: 'rule',
    stage: null,
    conditionsOp: 'and',
    conditions: [{ field: 'payee', op: 'is', value: 'shop', type: 'id' }],
    actions: [{ op: 'set', field: 'category', value: 'food', type: 'id' }],
    ...changes,
  };
}

const food = [
  { op: 'set' as const, field: 'category', value: 'food', type: 'id' },
];

describe('toSimpleRule', () => {
  const plain: Array<[string, RuleEntity]> = [
    ['a payee', rule({})],
    [
      'several payees',
      rule({
        conditions: [
          { field: 'payee', op: 'oneOf', value: ['a', 'b'], type: 'id' },
        ],
      }),
    ],
    [
      'a payee and an amount',
      rule({
        conditions: [
          { field: 'payee', op: 'is', value: 'shop', type: 'id' },
          { field: 'amount', op: 'isapprox', value: -699, type: 'number' },
        ],
      }),
    ],
    [
      'a part of the bank text, with a name and a category',
      rule({
        conditions: [
          {
            field: 'imported_payee',
            op: 'contains',
            value: 'monoprix',
            type: 'string',
          },
        ],
        actions: [
          { op: 'set', field: 'payee', value: 'shop', type: 'id' },
          ...food,
        ],
      }),
    ],
    [
      'the names the app remembers after a merge',
      rule({
        stage: 'pre',
        conditions: [
          {
            field: 'imported_payee',
            op: 'oneOf',
            value: ['Shop 1', 'Shop 2'],
            type: 'string',
          },
        ],
        actions: [{ op: 'set', field: 'payee', value: 'shop', type: 'id' }],
      }),
    ],
  ];

  test.each(plain)('%s goes through the form unchanged', (_, original) => {
    const simple = toSimpleRule(original);
    expect(simple).not.toBeNull();
    expect(fromSimpleRule(simple!, original)).toEqual(original);
    expect(isSimpleRuleComplete(simple!)).toBe(true);
  });

  const full: Array<[string, Partial<RuleEntity>]> = [
    ['a late stage', { stage: 'post' }],
    ['no conditions', { conditions: [] }],
    ['no actions', { actions: [] }],
    [
      'any of two conditions',
      {
        conditionsOp: 'or',
        conditions: [
          { field: 'payee', op: 'is', value: 'shop' },
          { field: 'amount', op: 'is', value: -699 },
        ],
      },
    ],
    [
      'another field',
      { conditions: [{ field: 'account', op: 'is', value: 'a' }] },
    ],
    [
      'the opposite',
      { conditions: [{ field: 'payee', op: 'isNot', value: 'shop' }] },
    ],
    [
      'no payee at all',
      {
        conditions: [
          { field: 'payee', op: 'is', value: null as unknown as string },
        ],
      },
    ],
    [
      'an amount range',
      {
        conditions: [
          { field: 'payee', op: 'is', value: 'shop' },
          { field: 'amount', op: 'gt', value: -699 },
        ],
      },
    ],
    [
      'an amount with a direction',
      {
        conditions: [
          { field: 'payee', op: 'is', value: 'shop' },
          {
            field: 'amount',
            op: 'is',
            value: 699,
            options: { outflow: true },
          },
        ],
      },
    ],
    [
      'spaces around the text',
      {
        conditions: [{ field: 'imported_payee', op: 'contains', value: 'cb ' }],
      },
    ],
    [
      'taking the category away',
      { actions: [{ op: 'set', field: 'category', value: null }] },
    ],
    [
      'another name for a payee',
      { actions: [{ op: 'set', field: 'payee', value: 'other' }] },
    ],
    [
      'a memo',
      { actions: [...food, { op: 'set', field: 'notes', value: 'x' }] },
    ],
    [
      'a formula',
      {
        actions: [
          {
            op: 'set',
            field: 'category',
            value: 'food',
            options: { formula: '=1' },
          },
        ],
      },
    ],
    ['a schedule', { actions: [{ op: 'link-schedule', value: 'schedule' }] }],
    [
      'a split',
      {
        actions: [
          {
            op: 'set',
            field: 'category',
            value: 'food',
            options: { splitIndex: 1 },
          },
        ],
      },
    ],
  ];

  test.each(full)('%s needs the full editor', (_, changes) => {
    expect(toSimpleRule(rule(changes))).toBeNull();
  });

  test('a new, still empty rule starts in the plain form', () => {
    const blank: NewRuleEntity = {
      stage: null,
      conditionsOp: 'and',
      conditions: [
        { field: 'payee', op: 'is', value: null as unknown as string },
      ],
      actions: [{ op: 'set', field: 'category', value: null }],
    };
    const simple = toSimpleRule(blank);
    expect(simple).toEqual({
      when: { by: 'payee', payees: [] },
      amount: null,
      category: null,
      payee: null,
    });
    expect(isSimpleRuleComplete(simple!)).toBe(false);
  });
});

describe('findRivalRules', () => {
  const byText = (texts: string[], set: Partial<SimpleRule>): SimpleRule => ({
    when: { by: 'text', texts, isWhole: false },
    amount: null,
    category: null,
    payee: null,
    ...set,
  });

  test('finds a rule for the same payee, not one for an amount', () => {
    const rules = [
      rule({ id: 'same' }),
      rule({
        id: 'other',
        conditions: [{ field: 'payee', op: 'is', value: 'b' }],
      }),
      rule({
        id: 'amount',
        conditions: [
          { field: 'payee', op: 'is', value: 'shop' },
          { field: 'amount', op: 'is', value: -699 },
        ],
      }),
    ];
    const simple = { ...toSimpleRule(rule({}))!, category: 'fun' };
    expect(findRivalRules(simple, undefined, rules).map(r => r.id)).toEqual([
      'same',
    ]);
    expect(findRivalRules(simple, 'same', rules)).toEqual([]);
  });

  test('keeps the name a replaced rule gave', () => {
    const old = fromSimpleRule(
      byText(['MONOPRIX'], { category: 'food', payee: 'shop' }),
      rule({ id: 'old' }),
    );
    const simple = byText(['monoprix'], { category: 'fun' });
    const rivals = findRivalRules(simple, undefined, [old]);
    expect(rivals).toHaveLength(1);
    expect(takeOverRivals(simple, rivals)).toMatchObject({
      category: 'fun',
      payee: 'shop',
    });
  });

  test('a rule that only gives a name is no rival of one for a category', () => {
    const old = fromSimpleRule(byText(['a'], { payee: 'shop' }), rule({}));
    expect(
      findRivalRules(byText(['a'], { category: 'fun' }), undefined, [old]),
    ).toEqual([]);
  });
});
