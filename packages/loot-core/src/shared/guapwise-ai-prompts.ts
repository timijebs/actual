/**
 * GuapWise: ready-made questions a connected AI offers the user (MCP
 * prompts). No imports, so the sync server can bundle it.
 */
export type AiPrompt = {
  name: string;
  title: string;
  description: string;
  /** Only of use when the connection may change things. */
  isChange: boolean;
  arguments: Array<{ name: string; description: string; required: boolean }>;
  /** `{name}` is filled in with the argument; an empty one drops its line. */
  text: string;
};

const PLAIN =
  'Keep it short and in plain words, use the names of my own categories, and do not lecture me.';

export const AI_PROMPTS: AiPrompt[] = [
  {
    name: 'monthly_check_in',
    title: 'Monthly check-in',
    description: 'How last month went, and what to change this month.',
    isChange: false,
    arguments: [],
    text: `Do a monthly check-in of my budget with me.

1. Compare last month with the three months before it (get_spending by category). Name what stands out, good and bad, with amounts.
2. Look at this month (get_budget_month): what is overspent, what still needs money, and what comes up (list_bills).
3. Give me at most three things to do now, the most useful first. If money has to move, say from which category to which, and how much.

${PLAIN}`,
  },
  {
    name: 'can_i_afford',
    title: 'Can I afford this?',
    description: 'Checks a purchase against the budget and the bills to come.',
    isChange: false,
    arguments: [
      {
        name: 'what',
        description: 'What you want to buy, and its price',
        required: true,
      },
      {
        name: 'when',
        description: 'When you would pay it. Today if left out',
        required: false,
      },
    ],
    text: `Can I afford this: {what}
When: {when}

Check both sides. First the budget: which category is it for, and how much is available there (get_budget_month)? Then the cash: does an account drop too low before the next income comes in (get_outlook with what_if)? If it is paid in instalments, count every one.

Start with yes, no, or yes if. If the category is short, show which categories could give the money and what each gives up. If it is no, work out when it could be a yes. ${PLAIN}`,
  },
  {
    name: 'payday_plan',
    title: 'Plan my payday',
    description: 'Finds a place for all the money that came in.',
    isChange: false,
    arguments: [],
    text: `Money came in. Help me give all of it a purpose.

See how much is unassigned (get_overview), what this month still needs and which bills come before the next income (get_budget_month, list_bills). Propose what each category gets, in this order: bills and housing, food and getting around, debt, what I save for, then fun. Never plan with money that has not arrived.

Show the plan as a short list that ends at 0 unassigned, and ask me before you assign anything. ${PLAIN}`,
  },
  {
    name: 'sort_my_transactions',
    title: 'Sort my transactions',
    description: 'Finds what has no category yet, and proposes one for each.',
    isChange: true,
    arguments: [],
    text: `Sort the transactions that have no category yet (list_transactions with needs_category).

Look at how I sorted the same payee before. Show me your proposal as a short list: payee, amount, category. Put the ones you are not sure about apart, and ask me about those. After my yes, save them in one go. If the same payee keeps coming back, offer to add a rule for it. ${PLAIN}`,
  },
  {
    name: 'find_savings',
    title: 'Find money I could save',
    description: 'Subscriptions, prices that went up and small leaks.',
    isChange: false,
    arguments: [],
    text: `Look through the last six months of my spending for money I could save: subscriptions and whether I seem to use them, prices that went up, things paid twice, fees, and small amounts that add up to a lot.

Give me the five biggest, each with what it costs a year and how sure you are. Leave out housing and food basics unless something is clearly off. ${PLAIN}`,
  },
  {
    name: 'get_out_of_debt',
    title: 'Plan my way out of debt',
    description: 'Which debt first, how much, and when it is gone.',
    isChange: false,
    arguments: [],
    text: `Help me plan my way out of debt.

List what I owe (list_accounts, and the Pay in N plans from list_bills) with the interest and the payment of each. Ask me for what is missing. See how much my budget could really spare each month, after bills and food. Then compare paying the highest interest first with the smallest debt first: when each debt would be gone and what it costs in interest. Recommend one. Say that these are estimates. ${PLAIN}`,
  },
  {
    name: 'tidy_up',
    title: 'Tidy up my budget',
    description:
      'Shops with several names, missing bills, categories nobody uses.',
    isChange: true,
    arguments: [],
    text: `Tidy up my budget with me, one thing at a time, and ask before each change:

1. Payees that are the same shop (list_payees with look_alikes).
2. Payments that come back every month but are not among my bills (list_transactions, list_bills).
3. Payees I always sort the same way that have no rule yet (list_rules).
4. Categories without any spending or money in the last six months: offer to hide them.

Tell me first how many of each you found. ${PLAIN}`,
  },
];

export function aiPromptsFor(permission: 'look' | 'change'): AiPrompt[] {
  return AI_PROMPTS.filter(
    prompt => permission === 'change' || !prompt.isChange,
  );
}

/** The question with what the user typed in it. */
export function fillPrompt(
  prompt: AiPrompt,
  values: Record<string, string | undefined>,
): string {
  const empty = prompt.arguments.filter(({ name }) => !values[name]?.trim());
  return prompt.text
    .split('\n')
    .filter(line => !empty.some(({ name }) => line.includes(`{${name}}`)))
    .join('\n')
    .replace(/\{(\w+)\}/g, (all, name: string) => values[name]?.trim() ?? all);
}
