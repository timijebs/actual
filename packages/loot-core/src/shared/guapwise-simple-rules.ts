/**
 * GuapWise: the plain form of a rule, "when the payee is X, use category Y".
 *
 * A rule fits the plain form only when nothing about it would be lost there.
 * Every other rule opens in the full editor, exactly as it is stored.
 */
import type {
  NewRuleEntity,
  RuleActionEntity,
  RuleConditionEntity,
  RuleEntity,
} from '#types/models';

export type SimpleRuleWhen =
  | { by: 'payee'; payees: string[] }
  /** What the bank wrote: a part of it, or the whole text. */
  | { by: 'text'; texts: string[]; isWhole: boolean };

export type SimpleRule = {
  when: SimpleRuleWhen;
  /** Signed, in cents: money out is negative. */
  amount: { value: number; isAbout: boolean } | null;
  category: string | null;
  /** The name to give the payee. Only with the bank's text. */
  payee: string | null;
};

type AnyRule = RuleEntity | NewRuleEntity;

function isText(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

function hasOptions(options: unknown): boolean {
  return (
    options != null &&
    // `splitIndex: 0` is the payment itself, so it changes nothing
    Object.values(options).some(
      value => typeof value === 'string' || Boolean(value),
    )
  );
}

function readWhen(
  condition: RuleConditionEntity,
  isNew: boolean,
): SimpleRuleWhen | null {
  const { field, op, value } = condition;
  const values = op === 'oneOf' && Array.isArray(value) ? value : [value];
  const texts = values.filter(isText);
  // A new rule may still be empty. A saved one means "no payee" with it.
  if (texts.length !== values.length && !isNew) {
    return null;
  }
  // The form tidies spaces away, and here they may be meant
  if (!isNew && (!texts.length || texts.some(text => text !== text.trim()))) {
    return null;
  }

  if (field === 'payee' && (op === 'is' || op === 'oneOf')) {
    return { by: 'payee', payees: texts };
  }
  if (field === 'imported_payee' && (op === 'is' || op === 'oneOf')) {
    return { by: 'text', texts, isWhole: true };
  }
  if (field === 'imported_payee' && op === 'contains') {
    return { by: 'text', texts, isWhole: false };
  }
  return null;
}

/** The plain form of a rule, or null when it needs the full editor. */
export function toSimpleRule(rule: AnyRule): SimpleRule | null {
  const isNew = !('id' in rule && rule.id);
  const { conditions, actions, conditionsOp, stage } = rule;

  if (
    stage === 'post' ||
    conditions.length < 1 ||
    conditions.length > 2 ||
    (conditions.length === 2 && conditionsOp !== 'and') ||
    conditions.some(condition => hasOptions(condition.options))
  ) {
    return null;
  }

  const amountCondition = conditions.find(({ field }) => field === 'amount');
  const mainConditions = conditions.filter(({ field }) => field !== 'amount');
  if (mainConditions.length !== 1) {
    return null;
  }
  const when = readWhen(mainConditions[0], isNew);
  if (!when) {
    return null;
  }

  let amount: SimpleRule['amount'] = null;
  if (amountCondition) {
    const { op, value } = amountCondition;
    if (
      (op !== 'is' && op !== 'isapprox') ||
      typeof value !== 'number' ||
      value === 0
    ) {
      return null;
    }
    amount = { value, isAbout: op === 'isapprox' };
  }

  const set = new Map<string, string | null>();
  for (const action of actions) {
    if (
      action.op !== 'set' ||
      (action.field !== 'category' && action.field !== 'payee') ||
      set.has(action.field) ||
      hasOptions(action.options)
    ) {
      return null;
    }
    const value: unknown = action.value;
    if (!isText(value) && !isNew) {
      return null;
    }
    set.set(action.field, isText(value) ? value : null);
  }
  if (set.size === 0 || (when.by === 'payee' && set.has('payee'))) {
    return null;
  }

  return {
    when,
    amount,
    category: set.get('category') ?? null,
    payee: set.get('payee') ?? null,
  };
}

/** Whether everything the rule needs is filled in. */
export function isSimpleRuleComplete({
  when,
  amount,
  category,
  payee,
}: SimpleRule): boolean {
  const values = when.by === 'payee' ? when.payees : when.texts;
  return (
    values.length > 0 &&
    values.every(value => value.trim() !== '') &&
    (amount == null || amount.value !== 0) &&
    (category != null || (when.by === 'text' && payee != null))
  );
}

/** The rule as it is stored. `base` keeps what the plain form doesn't show. */
export function fromSimpleRule<T extends AnyRule>(
  { when, amount, category, payee }: SimpleRule,
  base: T,
): T {
  const conditions: RuleConditionEntity[] = [];
  if (when.by === 'payee') {
    conditions.push(
      when.payees.length > 1
        ? { field: 'payee', op: 'oneOf', value: when.payees, type: 'id' }
        : {
            field: 'payee',
            op: 'is',
            // Null only on its way to the full editor, never when saved
            value: when.payees[0] ?? (null as unknown as string),
            type: 'id',
          },
    );
  } else {
    const texts = when.texts.map(text => text.trim());
    conditions.push(
      when.isWhole && texts.length > 1
        ? {
            field: 'imported_payee',
            op: 'oneOf',
            value: texts,
            type: 'string',
          }
        : {
            field: 'imported_payee',
            op: when.isWhole ? 'is' : 'contains',
            value: texts[0] ?? '',
            type: 'string',
          },
    );
  }
  if (amount) {
    conditions.push({
      field: 'amount',
      op: amount.isAbout ? 'isapprox' : 'is',
      value: amount.value,
      type: 'number',
    });
  }

  const actions: RuleActionEntity[] = [];
  if (payee != null && when.by === 'text') {
    actions.push({ op: 'set', field: 'payee', value: payee, type: 'id' });
  }
  if (category != null || actions.length === 0) {
    actions.push({ op: 'set', field: 'category', value: category, type: 'id' });
  }

  return { ...base, conditionsOp: 'and', conditions, actions };
}

function whenKey(when: SimpleRuleWhen): string {
  return when.by === 'payee'
    ? JSON.stringify(['payee', ...[...when.payees].sort()])
    : JSON.stringify([
        when.isWhole ? 'whole' : 'part',
        ...when.texts.map(text => text.trim().toLowerCase()).sort(),
      ]);
}

/**
 * Other rules for exactly the same payments that set the same thing. Two of
 * them would fight, and which one wins would be a matter of luck.
 */
export function findRivalRules(
  simple: SimpleRule,
  ownId: string | undefined,
  rules: readonly RuleEntity[],
): Array<{ id: string; rule: SimpleRule }> {
  if (!isSimpleRuleComplete(simple)) {
    return [];
  }
  return rules.flatMap(rule => {
    if (rule.id === ownId) {
      return [];
    }
    const other = toSimpleRule(rule);
    const isRival =
      other != null &&
      whenKey(other.when) === whenKey(simple.when) &&
      other.amount?.value === simple.amount?.value &&
      other.amount?.isAbout === simple.amount?.isAbout &&
      ((other.category != null && simple.category != null) ||
        (other.payee != null && simple.payee != null));
    return isRival ? [{ id: rule.id, rule: other }] : [];
  });
}

/**
 * The form with what the rules it replaces also did, so that replacing a rule
 * for its category doesn't lose the name it gave, and the other way round.
 */
export function takeOverRivals(
  simple: SimpleRule,
  rivals: ReturnType<typeof findRivalRules>,
): SimpleRule {
  return rivals.reduce(
    (result, { rule }) => ({
      ...result,
      category: result.category ?? rule.category,
      payee: result.payee ?? rule.payee,
    }),
    simple,
  );
}
