import { tidyPayeeName } from '@actual-app/core/shared/guapwise-smart-sync';
import { q } from '@actual-app/core/shared/query';
import { ungroupTransactions } from '@actual-app/core/shared/transactions';
import type {
  NewRuleEntity,
  RuleActionEntity,
  RuleConditionEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';

import { aqlQuery } from '#queries/aqlQuery';

import type { RuleHints } from './SimpleRuleForm';

/** The start of a rule for payments like this one, its splits included. */
export function ruleFromPayment([
  payment,
  ...others
]: readonly TransactionEntity[]): { rule: NewRuleEntity; hints?: RuleHints } {
  const splits = others.filter(({ parent_id }) => parent_id === payment.id);
  const bankText = payment.imported_payee ?? '';

  // The everyday rule is for the payee, whatever the amount. The bank's text
  // often holds a date, so exactly that text never comes back.
  if (splits.length === 0 && payment.payee) {
    const shop = tidyPayeeName(bankText);
    return {
      rule: {
        stage: null,
        conditionsOp: 'and',
        conditions: [
          { field: 'payee', op: 'is', value: payment.payee, type: 'id' },
        ],
        actions: [
          {
            op: 'set',
            field: 'category',
            value: payment.category ?? null,
            type: 'id',
          },
        ],
      },
      hints: {
        // Only a piece that is really in the bank's text will be found
        text: bankText.toLowerCase().includes(shop.toLowerCase())
          ? shop
          : bankText,
        amount: payment.amount,
      },
    };
  }

  const who: RuleConditionEntity = bankText
    ? { field: 'imported_payee', op: 'is', value: bankText, type: 'string' }
    : { field: 'payee', op: 'is', value: payment.payee!, type: 'id' };
  const actions: RuleActionEntity[] =
    splits.length === 0
      ? [
          {
            op: 'set',
            field: 'category',
            value: payment.category,
            type: 'id',
            options: { splitIndex: 0 },
          },
        ]
      : splits.flatMap((split, index): RuleActionEntity[] => [
          {
            op: 'set-split-amount',
            value: split.amount,
            options: { splitIndex: index + 1, method: 'fixed-amount' },
          },
          {
            op: 'set',
            field: 'category',
            value: split.category,
            type: 'id',
            options: { splitIndex: index + 1 },
          },
        ]);

  return {
    rule: {
      stage: null,
      conditionsOp: 'and',
      conditions: [
        who,
        {
          field: 'amount',
          op: 'isapprox',
          value: payment.amount,
          type: 'number',
        },
      ],
      actions,
    },
  };
}

/** The same for payments that are only known by their ids. */
export async function ruleForPayments(ids: string[]) {
  const { data } = await aqlQuery(
    q('transactions')
      .filter({ id: { $oneof: ids } })
      .select('*')
      .options({ splits: 'grouped' }),
  );
  return ruleFromPayment(ungroupTransactions(data));
}
