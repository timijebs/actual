// GuapWise: runs the tool a connected AI asked for.
import { runMutator } from '#server/mutators';
import * as sheet from '#server/sheet';
import { AI_TOOLS, checkToolArgs } from '#shared/guapwise-ai';
import type { AiAccess, AiChange, AiToolName } from '#shared/guapwise-ai';

import {
  addAccount,
  closeAccount,
  editAccount,
  reopenAccount,
  setAccountBalance,
} from './guapwise-ai-accounts';
import { undoCells } from './guapwise-ai-changes';
import { AiToolError, loadContext } from './guapwise-ai-data';
import type { AiContext } from './guapwise-ai-data';
import {
  addTransactions,
  assignMoney,
  moveMoney,
  removeTransactions,
  setTarget,
  updateTransactions,
} from './guapwise-ai-edit';
import {
  getBudgetMonth,
  getNetWorth,
  getOutlook,
  getOverview,
  getSpending,
  listAccounts,
  listBills,
  listPayees,
  listRules,
  listTransactions,
} from './guapwise-ai-look';
import {
  addBill,
  addPayInN,
  editBill,
  payPayInN,
  removeBill,
  trackRefund,
} from './guapwise-ai-plans';
import {
  addCategories,
  addRule,
  editCategory,
  editCategoryGroup,
  mergePayees,
  pauseTarget,
  quickFill,
  removeRule,
  renamePayee,
  writeNote,
} from './guapwise-ai-setup';

export { AiToolError };

type Run<T> = (context: AiContext, args: object) => Promise<T>;

/** The arguments fit: `runAiTool` checks them against the tool's schema. */
function checked<Args extends object, T>(
  run: (context: AiContext, args: Args) => Promise<T>,
): Run<T> {
  return (context, args) => run(context, args as Args);
}

const LOOK: Partial<Record<AiToolName, Run<object>>> = {
  get_overview: checked(getOverview),
  list_accounts: checked(listAccounts),
  get_budget_month: checked(getBudgetMonth),
  list_transactions: checked(listTransactions),
  get_spending: checked(getSpending),
  list_bills: checked(listBills),
  get_outlook: checked(getOutlook),
  get_net_worth: checked(getNetWorth),
  list_payees: checked(listPayees),
  list_rules: checked(listRules),
};

const CHANGE: Partial<Record<AiToolName, Run<AiToolReply>>> = {
  add_transactions: checked(addTransactions),
  update_transactions: checked(updateTransactions),
  remove_transactions: checked(removeTransactions),
  assign_money: checked(assignMoney),
  move_money: checked(moveMoney),
  quick_fill: checked(quickFill),
  set_target: checked(setTarget),
  pause_target: checked(pauseTarget),
  add_bill: checked(addBill),
  edit_bill: checked(editBill),
  remove_bill: checked(removeBill),
  track_refund: checked(trackRefund),
  add_pay_in_n: checked(addPayInN),
  pay_pay_in_n: checked(payPayInN),
  add_account: checked(addAccount),
  edit_account: checked(editAccount),
  set_account_balance: checked(setAccountBalance),
  close_account: checked(closeAccount),
  reopen_account: checked(reopenAccount),
  add_categories: checked(addCategories),
  edit_category: checked(editCategory),
  edit_category_group: checked(editCategoryGroup),
  write_note: checked(writeNote),
  rename_payee: checked(renamePayee),
  merge_payees: checked(mergePayees),
  add_rule: checked(addRule),
  remove_rule: checked(removeRule),
};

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
  const problem = checkToolArgs(tool, args);
  if (problem) throw new AiToolError(problem);
  const context = await loadContext(access);
  const look = LOOK[name];
  if (look) return { result: await look(context, args), change: null };
  const changing = CHANGE[name];
  if (changing) return changing(context, args);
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
