// @ts-strict-ignore
import { logger } from '#platform/server/log';
import { createApp } from '#server/app';
import * as db from '#server/db';
import { RuleError } from '#server/errors';
import { mutator } from '#server/mutators';
import { batchMessages } from '#server/sync';
import * as rules from '#server/transactions/transaction-rules';
import { undoable } from '#server/undo';
import type {
  RuleActionEntity,
  RuleEntity,
  TransactionEntity,
} from '#types/models';

import {
  applyRuleToPayments,
  findRulePayments,
} from './guapwise-rule-payments';
import type { RulePayments, RuleReach } from './guapwise-rule-payments';

import { Action, Condition, rankRules } from '.';

function validateRule(rule: Partial<RuleEntity>) {
  // Returns an array of errors, the array is the same link as the
  // passed-in `array`, or null if there are no errors
  function runValidation<T>(array: T[], validate: (item: T) => unknown) {
    const result = array.map(item => {
      try {
        validate(item);
      } catch (e) {
        if (e instanceof RuleError) {
          logger.warn('Invalid rule', e);
          return e.type;
        }
        throw e;
      }
      return null;
    });

    return result.filter((res): res is string => typeof res === 'string').length
      ? result
      : null;
  }

  const conditionErrors = runValidation(
    rule.conditions,
    cond => new Condition(cond.op, cond.field, cond.value, cond.options),
  );

  const actionErrors = runValidation(rule.actions, action =>
    action.op === 'delete-transaction'
      ? new Action(action.op, null, null, null)
      : action.op === 'set-split-amount'
        ? new Action(action.op, null, action.value, action.options)
        : action.op === 'link-schedule'
          ? new Action(action.op, null, action.value, null)
          : action.op === 'prepend-notes' || action.op === 'append-notes'
            ? new Action(action.op, null, action.value, null)
            : new Action(action.op, action.field, action.value, action.options),
  );

  if (conditionErrors || actionErrors) {
    return {
      conditionErrors,
      actionErrors,
    };
  }

  return null;
}

type ValidationError = {
  conditionErrors: string[];
  actionErrors: string[];
};

export type RulesHandlers = {
  'rule-validate': typeof ruleValidate;
  'rule-add': typeof addRule;
  'rule-update': typeof updateRule;
  'rule-delete': typeof deleteRule;
  'rule-delete-all': typeof deleteAllRules;
  'rule-apply-actions': typeof applyRuleActions;
  'rule-add-payee-rename': typeof addRulePayeeRename;
  'rules-get': typeof getRules;
  'rule-get': typeof getRule;
  'rules-run': typeof runRules;
  'guapwise/rules-run-many': typeof runRulesForMany;
  'guapwise/rule-payments': typeof getRulePayments;
  'guapwise/rule-save': typeof saveRule;
};

// Expose functions to the client
export const app = createApp<RulesHandlers>();

app.method('rule-validate', ruleValidate);
app.method('rule-add', mutator(addRule));
app.method('rule-update', mutator(undoable(updateRule)));
app.method('rule-delete', mutator(undoable(deleteRule)));
app.method('rule-delete-all', mutator(undoable(deleteAllRules)));
app.method('rule-apply-actions', mutator(undoable(applyRuleActions)));
app.method('rule-add-payee-rename', mutator(addRulePayeeRename));
app.method('rules-get', getRules);
app.method('rule-get', getRule);
app.method('rules-run', runRules);
app.method('guapwise/rules-run-many', runRulesForMany);
app.method('guapwise/rule-payments', getRulePayments);
app.method('guapwise/rule-save', mutator(undoable(saveRule)));

async function ruleValidate(
  rule: Partial<RuleEntity>,
): Promise<{ error: ValidationError | null }> {
  const error = validateRule(rule);
  return { error };
}

async function addRule(
  rule: Omit<RuleEntity, 'id'>,
): Promise<{ error: ValidationError } | RuleEntity> {
  const error = validateRule(rule);
  if (error) {
    return { error };
  }

  const id = await rules.insertRule(rule);
  return { id, ...rule };
}

async function updateRule(
  rule: RuleEntity,
): Promise<{ error: ValidationError } | RuleEntity> {
  const error = validateRule(rule);
  if (error) {
    return { error };
  }

  await rules.updateRule(rule);
  return rule;
}

async function deleteRule(id: RuleEntity['id']) {
  return rules.deleteRule(id);
}

async function deleteAllRules(
  ids: Array<RuleEntity['id']>,
): Promise<{ someDeletionsFailed: boolean }> {
  let someDeletionsFailed = false;

  await batchMessages(async () => {
    for (const id of ids) {
      const res = await rules.deleteRule(id);
      if (res === false) {
        someDeletionsFailed = true;
      }
    }
  });

  return { someDeletionsFailed };
}

async function applyRuleActions({
  transactions,
  actions,
}: {
  transactions: TransactionEntity[];
  actions: Array<Action | RuleActionEntity>;
}): Promise<null | {
  added: TransactionEntity[];
  updated: unknown[];
  errors: string[];
}> {
  return rules.applyActions(transactions, actions);
}

async function addRulePayeeRename({
  fromNames,
  to,
}: {
  fromNames: string[];
  to: string;
}): Promise<string> {
  return rules.updatePayeeRenameRule(fromNames, to);
}

async function getRule({
  id,
}: {
  id: RuleEntity['id'];
}): Promise<RuleEntity | null> {
  const rule = rules.getRules().find(rule => rule.id === id);
  return rule ? rule.serialize() : null;
}

async function getRules() {
  return rankRules(rules.getRules()).map(rule => rule.serialize());
}

async function runRules({
  transaction,
}: {
  transaction: TransactionEntity;
}): Promise<TransactionEntity> {
  return rules.runRules(transaction);
}

/**
 * GuapWise: the rules for a list of transactions, such as a screen's upcoming
 * ones, in one call. What the rules look up is read once for all of them.
 */
async function runRulesForMany({
  transactions,
}: {
  transactions: TransactionEntity[];
}): Promise<TransactionEntity[]> {
  const accounts = new Map(
    (await db.getAccounts()).map(account => [account.id, account]),
  );
  const lookups = rules.createRuleLookups();
  const results: TransactionEntity[] = [];
  for (const transaction of transactions) {
    results.push(await rules.runRules(transaction, accounts, lookups));
  }
  return results;
}

/** GuapWise: the payments already there that a plain rule fits. */
async function getRulePayments({
  rule,
}: {
  rule: Pick<RuleEntity, 'conditions' | 'actions'>;
}): Promise<RulePayments> {
  return findRulePayments(rule);
}

/**
 * GuapWise: saves a rule from the plain form, takes away the rules it
 * replaces and changes past payments if asked, all as one step to undo.
 */
async function saveRule({
  rule,
  replaces = [],
  reach = 'new',
}: {
  rule: Omit<RuleEntity, 'id'> & { id?: string };
  replaces?: Array<RuleEntity['id']>;
  reach?: RuleReach;
}): Promise<
  { error: ValidationError } | { rule: RuleEntity; changed: number }
> {
  const error = validateRule(rule);
  if (error) {
    return { error };
  }

  let id = rule.id;
  if (id) {
    await rules.updateRule(rule);
  } else {
    id = await rules.insertRule(rule);
  }
  for (const other of replaces) {
    if (other !== id) {
      await rules.deleteRule(other);
    }
  }
  const changed = await applyRuleToPayments(rule, reach);
  return { rule: { ...rule, id }, changed };
}
