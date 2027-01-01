// GuapWise: what a connected AI can do to keep the budget tidy: Quick fill,
// pausing a target, categories and groups, notes, payees and rules. Deleting
// a category stays out of its reach; hiding one does the same with no loss.
import {
  applyAutoAssign,
  getCategoryNeeds,
  previewAutoAssign,
} from '#server/budget/guapwise-auto-assign';
import type { AutoAssignOption } from '#server/budget/guapwise-auto-assign';
import * as db from '#server/db';
import { app as payeesApp } from '#server/payees/app';
import { app as rulesApp } from '#server/rules/app';
import type { RuleReach } from '#server/rules/guapwise-rule-payments';
import { getRules } from '#server/transactions/transaction-rules';
import {
  findRivalRules,
  fromSimpleRule,
  takeOverRivals,
} from '#shared/guapwise-simple-rules';
import type { SimpleRule } from '#shared/guapwise-simple-rules';
import * as monthUtils from '#shared/months';

import {
  AiToolError,
  askFirst,
  findAccount,
  findCategory,
  findExpenseCategory,
  isSameName,
  money,
  toAmount,
  toCents,
} from './guapwise-ai-data';
import type { AiCategory, AiContext } from './guapwise-ai-data';
import {
  change,
  leftToAssign,
  monthName,
  payeeMaker,
} from './guapwise-ai-edit';
import {
  cell,
  describeRules,
  findPayee,
  loadPayees,
  monthNoteId,
  readNotes,
  readyMonth,
  unassignedNow,
} from './guapwise-ai-look';
import type { AiPayee } from './guapwise-ai-look';

const QUICK_FILLS = {
  fund_targets: 'underfunded',
  assigned_last_month: 'assigned-last-month',
  spent_last_month: 'spent-last-month',
  average_assigned: 'average-assigned',
  average_spent: 'average-spent',
  take_back_unused: 'reset-available',
  clear_assigned: 'reset-assigned',
} satisfies Record<string, AutoAssignOption>;

const QUICK_FILL_WORDS: Record<keyof typeof QUICK_FILLS, string> = {
  fund_targets: 'funded the targets',
  assigned_last_month: 'assigned the same as last month',
  spent_last_month: 'assigned what was spent last month',
  average_assigned: 'assigned the usual amounts of the last 3 months',
  average_spent: 'assigned the usual spending of the last 3 months',
  take_back_unused: 'took back what was not used',
  clear_assigned: 'took back everything assigned',
};

export type QuickFillArgs = {
  month: string;
  how: keyof typeof QUICK_FILLS;
  categories?: string[];
  confirmed?: boolean;
};

export async function quickFill(context: AiContext, args: QuickFillArgs) {
  const { month, how } = args;
  await readyMonth(month);
  const option = QUICK_FILLS[how];
  const chosen = args.categories?.map(name =>
    findExpenseCategory(context, name),
  );
  const hidden = chosen?.find(category => category.isHidden);
  if (hidden) {
    throw new AiToolError(
      `"${hidden.name}" is hidden, so Quick fill leaves it out.`,
    );
  }
  const categories =
    chosen ??
    [...context.categories.values()].filter(
      category => !category.isIncome && !category.isHidden,
    );
  const changes = [];
  let more = 0;
  for (const category of categories) {
    const before = cell(month, `budget-${category.id}`);
    const preview = await previewAutoAssign({
      month,
      categoryIds: [category.id],
    });
    // These three are told as money that moves, the others as the new amount
    const after =
      option === 'underfunded'
        ? before + preview[option]
        : option === 'reset-available' || option === 'reset-assigned'
          ? before - preview[option]
          : preview[option];
    if (after === before) continue;
    more += after - before;
    changes.push({
      category: category.name,
      assigned_now: toAmount(before),
      would_be: toAmount(after),
    });
  }
  if (changes.length === 0) {
    throw new AiToolError('Nothing would change: it is like that already.');
  }
  const unassigned = await unassignedNow();
  if (more > 0 && more > unassigned) {
    throw new AiToolError(
      `That needs ${money(more, context.currency)}, and only ${money(Math.max(0, unassigned), context.currency)} is unassigned. Money that is not there can't be assigned: agree with the user which categories come first, and use assign_money or send only those categories.`,
    );
  }
  const summary = `Quick fill for ${monthName(month)}: ${QUICK_FILL_WORDS[how]} (${changes.length === 1 ? changes[0].category : `${changes.length} categories`})`;
  if (!args.confirmed) {
    return askFirst(summary, {
      changes,
      unassigned_now: toAmount(unassigned),
      unassigned_after: toAmount(unassigned - more),
    });
  }
  const done = await change({ summary }, () =>
    applyAutoAssign({
      month,
      option,
      categoryIds: categories.map(({ id }) => id),
    }),
  );
  return {
    change: done,
    result: { done: summary, ...(await leftToAssign()), changes },
  };
}

export async function pauseTarget(
  context: AiContext,
  args: { category: string; month: string; paused: boolean },
) {
  const { month, paused } = args;
  await readyMonth(month);
  const category = findExpenseCategory(context, args.category);
  const need = (await getCategoryNeeds(month)).get(category.id);
  if (!need?.target && !need?.upcoming && paused) {
    throw new AiToolError(
      `"${category.name}" has no target in ${monthName(month)}, so there is nothing to pause.`,
    );
  }
  if (Boolean(need?.isPaused) === paused) {
    throw new AiToolError(
      `"${category.name}" is ${paused ? 'paused already' : 'not paused'} in ${monthName(month)}.`,
    );
  }
  const id = `guapwise-snoozed-${month}`;
  const saved = await db.first<{ value: string | null }>(
    'SELECT value FROM preferences WHERE id = ?',
    [id],
  );
  const others = (saved?.value ?? '')
    .split(',')
    .filter(each => each && each !== category.id);
  const summary = `${paused ? 'Paused' : 'Started again'} the target of ${category.name} for ${monthName(month)}`;
  const done = await change({ summary }, () =>
    db.update('preferences', {
      id,
      value: [...others, ...(paused ? [category.id] : [])].join(','),
    }),
  );
  return { change: done, result: { done: summary } };
}

type Group = {
  id: string;
  name: string;
  is_income: 0 | 1;
  hidden: 0 | 1 | null;
};

function loadGroups() {
  return db.all<Group>(
    `SELECT id, name, is_income, hidden FROM category_groups
     WHERE tombstone = 0 ORDER BY is_income, sort_order`,
  );
}

async function findGroup(wanted: string): Promise<Group> {
  const groups = await loadGroups();
  const found =
    groups.find(group => group.id === wanted || group.name === wanted) ??
    groups.find(group => isSameName(group.name, wanted));
  if (!found) {
    throw new AiToolError(
      `No group found for "${wanted}". There is: ${groups.map(({ name }) => name).join(', ')}`,
    );
  }
  return found;
}

function checkCategoryName(
  context: AiContext,
  wanted: string,
  own?: AiCategory,
): string {
  const name = wanted.trim();
  if (name === '') throw new AiToolError('A category needs a name.');
  const taken = [...context.categories.values()].find(
    category =>
      category.id !== own?.id &&
      (category.name === name || isSameName(category.name, name)),
  );
  if (taken) {
    throw new AiToolError(
      `There is a category called "${taken.name}" already${taken.isHidden ? ', hidden. edit_category can show it again' : ''}.`,
    );
  }
  return name;
}

export async function addCategories(
  context: AiContext,
  args: { group: string; names: string[] },
) {
  const names = args.names.map(name => checkCategoryName(context, name));
  const twice = names.find((name, index) =>
    names
      .slice(0, index)
      .some(other => other === name || isSameName(other, name)),
  );
  if (twice) throw new AiToolError(`"${twice}" is in the list twice.`);
  const groupName = args.group.trim();
  if (groupName === '') throw new AiToolError('The group needs a name.');
  const groups = await loadGroups();
  const group =
    groups.find(each => each.id === groupName || each.name === groupName) ??
    groups.find(each => isSameName(each.name, groupName));
  if (group?.hidden) {
    throw new AiToolError(
      `The group "${group.name}" is hidden. Show it with edit_category_group first.`,
    );
  }
  const summary = `Added ${names.length === 1 ? 'the category' : 'the categories'} ${names.join(', ')} to ${group ? group.name : `a new group, ${groupName}`}`;
  const made: Array<{ id: string; name: string }> = [];
  const done = await change({ summary }, async () => {
    const groupId =
      group?.id ?? (await db.insertCategoryGroup({ name: groupName }));
    for (const name of names) {
      const id = await db.insertCategory(
        { name, cat_group: groupId, is_income: group?.is_income ?? 0 },
        { atEnd: true },
      );
      made.push({ id, name });
    }
  });
  return { change: done, result: { done: summary, categories: made } };
}

const HIDDEN_MARK = /\s*\(hidden\)$/i;

export type EditCategoryArgs = {
  category: string;
  name?: string;
  group?: string;
  hidden?: boolean;
};

export async function editCategory(context: AiContext, args: EditCategoryArgs) {
  const category = findCategory(context, args.category);
  const row = await db.getCategory(category.id);
  const group = args.group ? await findGroup(args.group) : null;
  if (args.name === undefined && !group && args.hidden === undefined) {
    throw new AiToolError('Nothing to change was given.');
  }
  if (group && Boolean(group.is_income) !== category.isIncome) {
    throw new AiToolError(
      'Income categories stay with income, and the others outside it.',
    );
  }
  const month = monthUtils.currentMonth();
  if (args.hidden && !category.isIncome) {
    await readyMonth(month);
    const left = cell(month, `leftover-${category.id}`);
    if (left !== 0) {
      throw new AiToolError(
        `"${category.name}" still has ${money(left, context.currency)} this month. Move it with move_money first, or it is easily forgotten.`,
      );
    }
  }
  let name =
    args.name === undefined
      ? null
      : checkCategoryName(context, args.name, category);
  if (args.hidden === false && !name && HIDDEN_MARK.test(category.name)) {
    // The import from another app puts the mark there
    const plain = category.name.replace(HIDDEN_MARK, '');
    const isTaken = [...context.categories.values()].some(
      other => other.id !== category.id && isSameName(other.name, plain),
    );
    if (!isTaken) name = plain;
  }
  const parts = [
    ...(name ? [`renamed to ${name}`] : []),
    ...(group ? [`moved to ${group.name}`] : []),
    ...(args.hidden === undefined ? [] : [args.hidden ? 'hidden' : 'shown']),
  ];
  const summary = `Changed the category ${category.name}: ${parts.join(', ')}`;
  const done = await change({ summary }, async () => {
    if (name || args.hidden !== undefined) {
      await db.update('categories', {
        id: category.id,
        ...(name ? { name } : {}),
        ...(args.hidden === undefined ? {} : { hidden: args.hidden ? 1 : 0 }),
      });
    }
    if (group && group.id !== row?.cat_group) {
      await db.moveCategory(category.id, group.id);
    }
  });
  const isInHiddenGroup =
    args.hidden === false &&
    Boolean(
      (await loadGroups()).find(
        each => each.id === (group?.id ?? row?.cat_group),
      )?.hidden,
    );
  return {
    change: done,
    result: {
      done: summary,
      ...(isInHiddenGroup
        ? {
            careful:
              'Its group is hidden, so it still does not show. Use edit_category_group.',
          }
        : {}),
    },
  };
}

export async function editCategoryGroup(
  context: AiContext,
  args: { group: string; name?: string; hidden?: boolean },
) {
  const group = await findGroup(args.group);
  let name = args.name?.trim();
  if (args.name !== undefined && !name) {
    throw new AiToolError('The group needs a name.');
  }
  if (!name && args.hidden === undefined) {
    throw new AiToolError('Nothing to change was given.');
  }
  const others = (await loadGroups()).filter(({ id }) => id !== group.id);
  const taken = name
    ? others.find(
        other => other.name === name || isSameName(other.name, name ?? ''),
      )
    : undefined;
  if (taken) {
    throw new AiToolError(`There is a group called "${taken.name}" already.`);
  }
  if (args.hidden) {
    if (group.is_income) {
      throw new AiToolError('The group with income stays visible.');
    }
    const month = monthUtils.currentMonth();
    await readyMonth(month);
    const rows = await db.all<{ id: string; name: string }>(
      'SELECT id, name FROM categories WHERE cat_group = ? AND tombstone = 0',
      [group.id],
    );
    const full = rows.filter(({ id }) => cell(month, `leftover-${id}`) !== 0);
    if (full.length > 0) {
      throw new AiToolError(
        `There is still money in, or missing from: ${full.map(each => each.name).join(', ')}. Move it with move_money first.`,
      );
    }
  }
  if (args.hidden === false && !name && HIDDEN_MARK.test(group.name)) {
    const plain = group.name.replace(HIDDEN_MARK, '');
    if (!others.some(other => isSameName(other.name, plain))) name = plain;
  }
  const parts = [
    ...(name ? [`renamed to ${name}`] : []),
    ...(args.hidden === undefined ? [] : [args.hidden ? 'hidden' : 'shown']),
  ];
  const summary = `Changed the group ${group.name}: ${parts.join(', ')}`;
  const done = await change({ summary }, () =>
    db.update('category_groups', {
      id: group.id,
      ...(name ? { name } : {}),
      ...(args.hidden === undefined ? {} : { hidden: args.hidden ? 1 : 0 }),
    }),
  );
  return { change: done, result: { done: summary } };
}

export type WriteNoteArgs = {
  text: string;
  how: 'add' | 'replace';
  category?: string;
  month?: string;
  account?: string;
};

export async function writeNote(context: AiContext, args: WriteNoteArgs) {
  if (args.account && (args.category || args.month)) {
    throw new AiToolError('A note is on an account, or on the budget.');
  }
  const account = args.account ? findAccount(context, args.account) : null;
  const category = args.category ? findCategory(context, args.category) : null;
  let id: string;
  let where: string;
  if (account) {
    id = `account-${account.id}`;
    where = account.name;
  } else if (category) {
    id = args.month ? monthNoteId(category.id, args.month) : category.id;
    where = category.name + (args.month ? ` in ${monthName(args.month)}` : '');
  } else if (args.month) {
    id = `budget-${args.month}`;
    where = monthName(args.month);
  } else {
    throw new AiToolError(
      'Say what the note is on: a category, a month, both, or an account.',
    );
  }
  const text = args.text.trim();
  if (!text && args.how === 'add') {
    throw new AiToolError('There is no text to add.');
  }
  const before = (await readNotes()).get(id) ?? '';
  const note = args.how === 'add' && before ? `${before}\n${text}` : text;
  const summary = text
    ? `Wrote a note on ${where}`
    : `Removed the note on ${where}`;
  const done = await change(
    { summary, accounts: account ? [account.id] : [] },
    () => db.update('notes', { id, note }),
  );
  return { change: done, result: { done: summary, note } };
}

export async function renamePayee(
  context: AiContext,
  args: { payee: string; name: string },
) {
  const payees = await loadPayees(context);
  const payee = findPayee(payees, args.payee);
  const name = args.name.trim();
  if (name === '') throw new AiToolError('The payee needs a name.');
  if (name === payee.name) throw new AiToolError('That is its name already.');
  const taken = payees.find(
    other =>
      other.id !== payee.id && other.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) {
    throw new AiToolError(
      `There is a payee called "${taken.name}" already. Put the two together with merge_payees.`,
    );
  }
  const summary = `Renamed the payee ${payee.name} to ${name}`;
  const done = await change({ summary }, () =>
    db.updatePayee({ id: payee.id, name }),
  );
  return { change: done, result: { done: summary } };
}

export async function mergePayees(
  context: AiContext,
  args: { keep: string; merge: string[]; confirmed?: boolean },
) {
  const payees = await loadPayees(context);
  const keep = findPayee(payees, args.keep);
  const merge = [
    ...new Set(args.merge.map(wanted => findPayee(payees, wanted))),
  ];
  if (merge.includes(keep)) {
    throw new AiToolError(
      'The payee to keep is also in the list to merge. Use ids for payees with the same name.',
    );
  }
  const summary = `Put ${merge.map(({ name }) => name).join(', ')} together with ${keep.name}`;
  if (!args.confirmed) {
    const describe = ({ id, name, transactions }: AiPayee) => ({
      id,
      name,
      transactions,
    });
    return askFirst(summary, {
      keeps: describe(keep),
      becomes_the_same: merge.map(describe),
      careful:
        'All their transactions and rules get the name that stays. Later bank payments with the old names do too.',
    });
  }
  const done = await change({ summary }, () =>
    payeesApp.handlers['payees-merge']({
      targetId: keep.id,
      mergeIds: merge.map(({ id }) => id),
      rememberNames: true,
    }),
  );
  return { change: done, result: { done: summary } };
}

const REACH = {
  none: 'new',
  without_category: 'empty',
  all: 'all',
} satisfies Record<string, RuleReach>;

export type AddRuleArgs = {
  payees?: string[];
  bank_text?: string;
  amount?: number;
  category?: string;
  rename_to?: string;
  past?: keyof typeof REACH;
};

export async function addRule(context: AiContext, args: AddRuleArgs) {
  const text = args.bank_text?.trim() ?? '';
  if (Boolean(args.payees) === Boolean(text)) {
    throw new AiToolError(
      'Say which payments it is for: payees, or bank_text.',
    );
  }
  if (text && text.length < 3) {
    throw new AiToolError(
      `"${text}" is too short: it would fit too many payments.`,
    );
  }
  if (args.rename_to !== undefined && !text) {
    throw new AiToolError(
      'rename_to goes with bank_text. To rename a payee everywhere, use rename_payee.',
    );
  }
  if (!args.category && !args.rename_to?.trim()) {
    throw new AiToolError('Say what the rule gives: a category, or rename_to.');
  }
  const category = args.category ? findCategory(context, args.category) : null;
  const amount = args.amount == null ? null : toCents(args.amount);
  if (amount === 0) throw new AiToolError('The amount is 0.');
  const known = await loadPayees(context);
  const payees = args.payees?.map(name => findPayee(known, name)) ?? [];

  const what = text
    ? `the bank writes "${text}"`
    : `the payee is ${payees.map(({ name }) => name).join(' or ')}`;
  const gives = [
    ...(category ? [category.name] : []),
    ...(args.rename_to ? [`the name ${args.rename_to.trim()}`] : []),
  ].join(' and ');
  const summary = `Added a rule: when ${what}, use ${gives}`;
  let changed = 0;
  let id = '';
  const done = await change({ summary }, async () => {
    const simple: SimpleRule = {
      when: text
        ? { by: 'text', texts: [text], isWhole: false }
        : { by: 'payee', payees: payees.map(payee => payee.id) },
      amount: amount == null ? null : { value: amount, isAbout: false },
      category: category?.id ?? null,
      payee: args.rename_to?.trim() ? await payeeMaker()(args.rename_to) : null,
    };
    const rivals = findRivalRules(
      simple,
      undefined,
      getRules().map(rule => rule.serialize()),
    );
    const saved = await rulesApp.handlers['guapwise/rule-save']({
      rule: fromSimpleRule(takeOverRivals(simple, rivals), {
        stage: null,
        conditionsOp: 'and',
        conditions: [],
        actions: [],
      }),
      replaces: rivals.map(rival => rival.id),
      reach: REACH[args.past ?? 'none'],
    });
    if ('error' in saved) {
      throw new AiToolError('GuapWise does not take that rule.');
    }
    changed = saved.changed;
    id = saved.rule.id;
  });
  return {
    change: done,
    result: {
      done: summary,
      id,
      past_transactions_changed: changed,
      ...(changed > 0 ? await leftToAssign() : {}),
    },
  };
}

export async function removeRule(
  context: AiContext,
  args: { id: string; confirmed?: boolean },
) {
  const rule = (await describeRules(context)).find(each => each.id === args.id);
  if (!rule) {
    throw new AiToolError(
      `There is no rule ${args.id}. Use the ids list_rules gives. What belongs to a bill goes with remove_bill.`,
    );
  }
  const summary = `Removed the rule: when ${rule.when}, ${rule.then}`;
  if (!args.confirmed) {
    return askFirst(summary, { keeps: 'Transactions stay as they are.' });
  }
  const done = await change({ summary }, () =>
    rulesApp.handlers['rule-delete'](args.id),
  );
  return { change: done, result: { done: summary } };
}
