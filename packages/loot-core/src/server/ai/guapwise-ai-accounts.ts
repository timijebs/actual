// GuapWise: what a connected AI can do with accounts: add, rename, close,
// reopen, and set the balance of one that is typed in by hand. Deleting an
// account and everything about bank links stay out of its reach.
import { v4 as uuidv4 } from 'uuid';

import { getStartingBalancePayee } from '#server/accounts/payees';
import * as db from '#server/db';
import { batchUpdateTransactions } from '#server/transactions';
import { AI_ACCOUNT_TYPES } from '#shared/guapwise-ai';
import type { AiAccountType } from '#shared/guapwise-ai';
import { readHoldings } from '#shared/guapwise-holdings';
import * as monthUtils from '#shared/months';

import {
  AiToolError,
  askFirst,
  findAccount,
  findExpenseCategory,
  isSameName,
  money,
  readPref,
  toAmount,
  toCents,
  visibleAccounts,
} from './guapwise-ai-data';
import type { AiAccount, AiContext } from './guapwise-ai-data';
import {
  accountMoney,
  change,
  leftToAssign,
  transferPayee,
} from './guapwise-ai-edit';
import { balances, listAccounts, scheduledFrom } from './guapwise-ai-look';

type LoanArgs = {
  yearly_interest_percent?: number;
  monthly_payment?: number;
  extra_each_month?: number;
  repayments_start?: string;
};

const DEBT_TYPES: readonly AiAccountType[] = [
  ...AI_ACCOUNT_TYPES.loan,
  'liability',
];

function isBudgetType(type: AiAccountType) {
  return (AI_ACCOUNT_TYPES.budget as readonly string[]).includes(type);
}

function checkName(context: AiContext, name: string, own?: AiAccount) {
  const wanted = name.trim();
  if (wanted === '') throw new AiToolError('The account needs a name.');
  const taken = visibleAccounts(context).find(
    account => account.id !== own?.id && isSameName(account.name, wanted),
  );
  if (taken) {
    throw new AiToolError(
      `There is an account called "${taken.name}" already${taken.closed ? ', closed. reopen_account opens it again' : ''}.`,
    );
  }
  return wanted;
}

/** The loan's settings with the new terms; the rest stays as it was. */
async function loanSettings(accountId: string, loan: LoanArgs) {
  let saved: Record<string, unknown> = {};
  try {
    saved = JSON.parse((await readPref(`guapwise-loan-${accountId}`)) ?? '{}');
  } catch {
    // Unreadable: start again
  }
  const cents = (amount: number | undefined, what: string) =>
    amount == null ? undefined : toCents(amount, what);
  const changed = {
    rate: loan.yearly_interest_percent,
    payment: cents(loan.monthly_payment, 'monthly_payment'),
    extra: cents(loan.extra_each_month, 'extra_each_month'),
    startMonth: loan.repayments_start,
  };
  return JSON.stringify({
    ...saved,
    ...Object.fromEntries(
      Object.entries(changed).filter(([, value]) => value !== undefined),
    ),
  });
}

async function describeAccount(context: AiContext, id: string) {
  const { accounts } = await listAccounts(context, { closed: true });
  return (accounts as Array<Record<string, unknown>> | undefined)?.find(
    account => account.id === id,
  );
}

/** A context that knows an account made or renamed a moment ago. */
function withAccount(context: AiContext, account: AiAccount): AiContext {
  return {
    ...context,
    accounts: new Map([...context.accounts, [account.id, account]]),
  };
}

export type AddAccountArgs = {
  name: string;
  type: AiAccountType;
  balance?: number;
  loan?: LoanArgs;
};

export async function addAccount(context: AiContext, args: AddAccountArgs) {
  const name = checkName(context, args.name);
  const isBudget = isBudgetType(args.type);
  const isDebt = DEBT_TYPES.includes(args.type);
  if (args.loan && !isDebt) {
    throw new AiToolError('Only a loan or a debt has loan terms.');
  }
  const typed = toCents(args.balance ?? 0, 'balance');
  const balance = isDebt ? -Math.abs(typed) : typed;
  const summary = `Added the account ${name}${balance ? ` with ${money(balance, context.currency)}` : ''}`;
  let id = '';
  const done = await change({ summary }, async () => {
    id = await db.insertAccount({ name, offbudget: isBudget ? 0 : 1 });
    await db.insertPayee({ name: '', transfer_acct: id });
    await db.update('preferences', {
      id: `guapwise-account-type-${id}`,
      value: args.type,
    });
    if (args.loan) {
      await db.update('preferences', {
        id: `guapwise-loan-${id}`,
        value: await loanSettings(id, args.loan),
      });
    }
    if (balance !== 0) {
      const payee = await getStartingBalancePayee();
      await db.insertTransaction({
        account: id,
        amount: balance,
        category: isBudget ? payee.category : null,
        payee: payee.id,
        date: monthUtils.currentDay(),
        cleared: true,
        starting_balance_flag: true,
      });
    }
  });
  const made: AiAccount = {
    id,
    name,
    offbudget: isBudget ? 0 : 1,
    closed: 0,
    account_sync_source: null,
    last_sync: null,
    isHidden: false,
    currency: context.currency,
  };
  return {
    change: { ...done, accounts: [id] },
    result: {
      done: summary,
      ...(await leftToAssign()),
      account: await describeAccount(withAccount(context, made), id),
      bank_sync:
        'Linking a bank is only possible in GuapWise itself, by the user.',
    },
  };
}

export type EditAccountArgs = {
  account: string;
  name?: string;
  type?: AiAccountType;
  loan?: LoanArgs;
};

export async function editAccount(context: AiContext, args: EditAccountArgs) {
  const account = findAccount(context, args.account);
  const { type, loan } = args;
  const name =
    args.name === undefined ? null : checkName(context, args.name, account);
  if (!name && !type && !loan) {
    throw new AiToolError('Nothing to change was given.');
  }
  if (type && isBudgetType(type) === Boolean(account.offbudget)) {
    throw new AiToolError(
      account.offbudget
        ? `"${account.name}" is only followed, so it can't become a budget account: its past would suddenly count in the budget.`
        : `"${account.name}" is in the budget, so it can only be: ${AI_ACCOUNT_TYPES.budget.join(', ')}.`,
    );
  }
  if (loan && !account.offbudget) {
    throw new AiToolError(
      `"${account.name}" is in the budget. Only a loan or a debt has loan terms.`,
    );
  }
  const parts = [
    ...(name ? [`renamed to ${name}`] : []),
    ...(type ? [`now a ${type.replaceAll('-', ' ')}`] : []),
    ...(loan ? ['new loan terms'] : []),
  ];
  const summary = `Changed the account ${account.name}: ${parts.join(', ')}`;
  const done = await change({ summary, accounts: [account.id] }, async () => {
    if (name) await db.update('accounts', { id: account.id, name });
    if (type) {
      await db.update('preferences', {
        id: `guapwise-account-type-${account.id}`,
        value: type,
      });
    }
    if (loan) {
      await db.update('preferences', {
        id: `guapwise-loan-${account.id}`,
        value: await loanSettings(account.id, loan),
      });
    }
  });
  return {
    change: done,
    result: {
      done: summary,
      account: await describeAccount(
        withAccount(context, { ...account, name: name ?? account.name }),
        account.id,
      ),
    },
  };
}

export type SetBalanceArgs = {
  account: string;
  balance: number;
  notes?: string;
  category?: string;
  confirmed?: boolean;
};

/** Makes the balance right with one added line, as reconciling does. */
export async function setAccountBalance(
  context: AiContext,
  args: SetBalanceArgs,
) {
  const account = findAccount(context, args.account);
  if (account.closed) throw new AiToolError(`"${account.name}" is closed.`);
  if (account.account_sync_source) {
    throw new AiToolError(
      `"${account.name}" follows a bank. If its balance is wrong, a payment is missing or there twice: look for it with list_transactions.`,
    );
  }
  const { holdings } = readHoldings(
    await readPref(`guapwise-holdings-${account.id}`),
  );
  if (holdings.length > 0) {
    throw new AiToolError(
      `"${account.name}" follows live prices of what is in it. The user changes the holdings in GuapWise.`,
    );
  }
  if (args.category && account.offbudget) {
    throw new AiToolError(
      `"${account.name}" is only followed, so its transactions have no category.`,
    );
  }
  const category = args.category
    ? findExpenseCategory(context, args.category)
    : null;
  const wanted = toCents(args.balance, 'balance');
  const now = (await balances()).get(account.id) ?? 0;
  const difference = wanted - now;
  if (difference === 0) {
    throw new AiToolError(
      `"${account.name}" is at ${accountMoney(context, account, now)} already.`,
    );
  }
  const summary = `Set ${account.name} to ${accountMoney(context, account, wanted)} (it was ${accountMoney(context, account, now)})`;
  // In the budget this makes money appear or disappear
  if (!account.offbudget && !args.confirmed) {
    return askFirst(summary, {
      added_line: toAmount(difference),
      careful:
        'This account is in the budget. A difference usually means a payment is missing or there twice, so look for that first.',
    });
  }
  const done = await change({ summary, accounts: [account.id] }, () =>
    batchUpdateTransactions({
      added: [
        {
          id: uuidv4(),
          account: account.id,
          date: monthUtils.currentDay(),
          amount: difference,
          category: category?.id,
          notes: args.notes || 'Balance correction',
          cleared: true,
        },
      ],
      detectOrphanPayees: false,
    }),
  );
  return {
    change: done,
    result: {
      done: summary,
      ...(await leftToAssign()),
      balance: toAmount((await balances()).get(account.id) ?? 0),
    },
  };
}

export type CloseAccountArgs = {
  account: string;
  move_rest_to?: string;
  category?: string;
  confirmed?: boolean;
};

export async function closeAccount(context: AiContext, args: CloseAccountArgs) {
  const account = findAccount(context, args.account);
  if (account.closed) {
    throw new AiToolError(`"${account.name}" is closed already.`);
  }
  if (account.account_sync_source) {
    throw new AiToolError(
      `"${account.name}" is linked to a bank, and closing it ends that link for good. Only the user can do that, in GuapWise: open the account, then its menu, Close account.`,
    );
  }
  const balance = (await balances()).get(account.id) ?? 0;
  const target = args.move_rest_to
    ? findAccount(context, args.move_rest_to)
    : null;
  if (balance !== 0 && !target) {
    throw new AiToolError(
      `"${account.name}" still has ${accountMoney(context, account, balance)}. Ask the user which account that goes to, and send it as move_rest_to.` +
        (account.offbudget
          ? ' If the money is simply gone, set_account_balance to 0 first.'
          : ''),
    );
  }
  if (target && (target.id === account.id || target.closed)) {
    throw new AiToolError('The rest goes to another open account.');
  }
  const leavesBudget =
    balance !== 0 && !account.offbudget && target?.offbudget === 1;
  if (args.category && !leavesBudget) {
    throw new AiToolError(
      'A category is only needed when the rest leaves the budget.',
    );
  }
  if (leavesBudget && !args.category) {
    throw new AiToolError(
      `"${target.name}" is not part of the budget, so the money leaves it. Ask the user which category that is spent from.`,
    );
  }
  const category = args.category
    ? findExpenseCategory(context, args.category)
    : null;
  const summary =
    `Closed the account ${account.name}` +
    (balance !== 0 && target
      ? `, with ${accountMoney(context, account, balance)} moved to ${target.name}`
      : '');
  if (!args.confirmed) {
    const bills = await scheduledFrom(account.id);
    return askFirst(summary, {
      balance_now: toAmount(balance),
      keeps: 'Its history stays, and reopen_account opens it again.',
      ...(bills.length > 0
        ? {
            careful: `Still scheduled from this account: ${bills.join(', ')}. Move each to another account with edit_bill, or remove it.`,
          }
        : {}),
    });
  }
  const done = await change(
    { summary, accounts: [account.id, ...(target ? [target.id] : [])] },
    async () => {
      await db.update('accounts', { id: account.id, closed: 1 });
      if (balance !== 0 && target) {
        await batchUpdateTransactions({
          added: [
            {
              id: uuidv4(),
              account: account.id,
              payee: await transferPayee(target),
              amount: -balance,
              date: monthUtils.currentDay(),
              notes: 'Closing account',
              category: category?.id,
              cleared: true,
            },
          ],
          detectOrphanPayees: false,
        });
      }
    },
  );
  return { change: done, result: { done: summary, ...(await leftToAssign()) } };
}

export async function reopenAccount(
  context: AiContext,
  args: { account: string },
) {
  const account = findAccount(context, args.account);
  if (!account.closed) throw new AiToolError(`"${account.name}" is open.`);
  const summary = `Opened the account ${account.name} again`;
  const done = await change({ summary, accounts: [account.id] }, () =>
    db.update('accounts', { id: account.id, closed: 0 }),
  );
  return {
    change: done,
    result: {
      done: summary,
      balance: toAmount((await balances()).get(account.id) ?? 0),
      note: 'Money moved out when it was closed stays where it went.',
    },
  };
}
