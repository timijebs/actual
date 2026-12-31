/**
 * GuapWise: which rules the list shows and in what order. The rules behind
 * scheduled bills are kept apart: they come and go with their bill, and
 * between them your own rules were hard to find.
 */
import { getNormalisedString } from '@actual-app/core/shared/normalisation';
import type { RuleEntity, ScheduleEntity } from '@actual-app/core/types/models';
import { t } from 'i18next';

import { friendlyOp, mapField } from '#util/rule';
import { describeSchedule } from '#util/schedule';

type Named = { id: string; name: string };

export type RuleNames = {
  payees?: readonly Named[];
  categories?: readonly Named[];
  accounts?: readonly Named[];
  accountGroups?: readonly Named[];
  schedules?: readonly ScheduleEntity[];
};

/** Your own rules, or the ones that belong to scheduled bills. */
export type RulesShown = 'own' | 'bills';
/** 'run' is the order GuapWise follows them in. */
export type RulesOrder = 'name' | 'run';

function nameOfValue(
  field: string,
  value: unknown,
  { payees, categories, accounts, accountGroups }: RuleNames,
): string {
  if (value == null || value === '') {
    return '';
  }
  const lists: Record<string, readonly Named[] | undefined> = {
    payee: payees,
    category: categories,
    account: accounts,
    account_group: accountGroups,
  };
  if (field in lists) {
    return lists[field]?.find(({ id }) => id === value)?.name ?? t('(deleted)');
  }
  return typeof value === 'object' ? '' : String(value);
}

function namesOfValue(field: string, value: unknown, names: RuleNames) {
  return (Array.isArray(value) ? value : [value])
    .map(each => nameOfValue(field, each, names))
    .join(', ');
}

/** All a rule says, for the search. */
export function ruleToString(rule: RuleEntity, names: RuleNames): string {
  const conditions = rule.conditions.flatMap(({ field, op, value }) => [
    mapField(field),
    friendlyOp(op),
    namesOfValue(field, value, names),
  ]);
  const actions = rule.actions.flatMap(action => {
    switch (action.op) {
      case 'set':
        return [
          mapField(action.field),
          namesOfValue(action.field, action.value, names),
        ];
      case 'link-schedule': {
        const schedule = names.schedules?.find(({ id }) => id === action.value);
        const payee = names.payees?.find(({ id }) => id === schedule?._payee);
        return schedule
          ? [schedule.name, describeSchedule(schedule, payee)]
          : [];
      }
      case 'prepend-notes':
      case 'append-notes':
        return [friendlyOp(action.op), action.value];
      default:
        return [friendlyOp(action.op)];
    }
  });
  return [...conditions, ...actions].filter(Boolean).join(' ');
}

/** What to look a rule up by: who the payment is with, when it says so. */
function ruleName(rule: RuleEntity, names: RuleNames): string {
  const bill = rule.actions.find(action => action.op === 'link-schedule');
  const billName = names.schedules?.find(({ id }) => id === bill?.value)?.name;
  if (billName) {
    return billName;
  }
  const main =
    rule.conditions.find(({ field }) => field === 'payee') ??
    rule.conditions.find(({ field }) => field === 'imported_payee') ??
    rule.conditions.find(({ field }) => field !== 'amount') ??
    rule.conditions[0];
  return main ? namesOfValue(main.field, main.value, names) : '';
}

export function isBillRule(rule: RuleEntity): boolean {
  return rule.actions.some(({ op }) => op === 'link-schedule');
}

export function arrangeRules(
  rules: readonly RuleEntity[],
  names: RuleNames,
  {
    filter,
    shown,
    order,
  }: {
    filter: string;
    /** Null as long as nothing was chosen. */
    shown: RulesShown | null;
    order: RulesOrder;
  },
): {
  rules: RuleEntity[];
  shown: RulesShown;
  counts: Record<RulesShown, number>;
  /** With no bills at all there is nothing to keep apart. */
  hasBills: boolean;
} {
  const finished = new Set(
    names.schedules?.filter(({ completed }) => completed).map(s => s.rule),
  );
  const current = rules.filter(({ id }) => !finished.has(id));
  const wanted = getNormalisedString(filter.trim());
  const found = wanted
    ? current.filter(rule =>
        getNormalisedString(ruleToString(rule, names)).includes(wanted),
      )
    : current;

  const bills = found.filter(isBillRule);
  const own = found.filter(rule => !isBillRule(rule));
  const used =
    shown ?? (own.length === 0 && bills.length > 0 ? 'bills' : 'own');
  const list = used === 'bills' ? bills : own;

  return {
    rules:
      order === 'run'
        ? list
        : list
            .map(rule => ({ rule, name: ruleName(rule, names) }))
            .sort((a, b) =>
              a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
            )
            .map(({ rule }) => rule),
    shown: used,
    counts: { own: own.length, bills: bills.length },
    hasBills: current.some(isBillRule),
  };
}
