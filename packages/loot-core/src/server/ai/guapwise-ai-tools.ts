// GuapWise: runs the tool a connected AI asked for.
import { runMutator } from '#server/mutators';
import * as sheet from '#server/sheet';
import { AI_TOOLS, checkToolArgs } from '#shared/guapwise-ai';
import type { AiAccess, AiChange, AiToolName } from '#shared/guapwise-ai';

import { undoCells } from './guapwise-ai-changes';
import { AiToolError, loadContext } from './guapwise-ai-data';
import type { AiContext } from './guapwise-ai-data';
import {
  addTransactions,
  assignMoney,
  moveMoney,
  setTarget,
  updateTransactions,
} from './guapwise-ai-edit';
import {
  getBudgetMonth,
  getOutlook,
  getOverview,
  getSpending,
  listAccounts,
  listBills,
  listTransactions,
} from './guapwise-ai-look';

export { AiToolError };

type Args<T extends (context: AiContext, args: never) => unknown> =
  Parameters<T>[1];

const LOOK = {
  get_overview: getOverview,
  list_accounts: listAccounts,
  get_budget_month: (context: AiContext, args: object) =>
    getBudgetMonth(context, args),
  list_transactions: (context: AiContext, args: object) =>
    listTransactions(context, args),
  get_spending: (context: AiContext, args: object) =>
    getSpending(context, args as Args<typeof getSpending>),
  list_bills: (context: AiContext, args: object) => listBills(context, args),
  get_outlook: (context: AiContext, args: object) => getOutlook(context, args),
};

const CHANGE = {
  add_transactions: (context: AiContext, args: object) =>
    addTransactions(context, args as Args<typeof addTransactions>),
  update_transactions: (context: AiContext, args: object) =>
    updateTransactions(context, args as Args<typeof updateTransactions>),
  assign_money: (context: AiContext, args: object) =>
    assignMoney(context, args as Args<typeof assignMoney>),
  move_money: (context: AiContext, args: object) =>
    moveMoney(context, args as Args<typeof moveMoney>),
  set_target: (context: AiContext, args: object) =>
    setTarget(context, args as Args<typeof setTarget>),
};

function isIn<T extends object>(
  tools: T,
  name: string,
): name is keyof T & string {
  return Object.hasOwn(tools, name);
}

export type AiToolReply = { result: object; change: AiChange | null };

/**
 * Runs one tool. `list_changes` and `undo_change` are not here: the sync
 * server keeps the list, and undoes through `undoAiChange`.
 */
export async function runAiTool(
  name: AiToolName,
  args: object,
  access: AiAccess,
): Promise<AiToolReply> {
  const tool = AI_TOOLS.find(each => each.name === name);
  if (!tool) throw new AiToolError(`There is no tool called ${name}.`);
  if (tool.isChange && access.permission !== 'change') {
    throw new AiToolError(
      'This connection can only look. The user can allow changes in GuapWise under Settings, Connect your AI.',
    );
  }
  // Checked against the schema, so the casts above hold
  const problem = checkToolArgs(tool, args);
  if (problem) throw new AiToolError(problem);
  const context = await loadContext(access);
  if (isIn(LOOK, name)) {
    return { result: await LOOK[name](context, args), change: null };
  }
  if (isIn(CHANGE, name)) return CHANGE[name](context, args);
  throw new AiToolError(`There is no tool called ${name} here.`);
}

/** Puts back what one change did. */
export async function undoAiChange(
  cells: AiChange['cells'],
): Promise<{ kept: number }> {
  const result = await runMutator(() => undoCells(cells));
  await sheet.waitOnSpreadsheet();
  return result;
}
