import { useTranslation } from 'react-i18next';

import { useFormat } from '#hooks/useFormat';

import type { DemoStepId } from './demoTour';
import type { GuideId } from './guideIds';

/**
 * What "Show me" can point at. Each name is a CSS selector for something
 * on screen: a `data-guide` mark put there for the guides, or a test id the
 * screen already had. A test checks that every mark still exists.
 */
export const GUIDE_TARGETS = {
  unassigned: '[data-guide="unassigned"]',
  'assign-button': '[data-guide="assign-button"]',
  'assign-by-hand': '[data-guide="assign-by-hand"]',
  'assign-ways': '[data-guide="assign-ways"]',
  'budget-table': '[data-guide="budget-table"]',
  'category-row': '[data-guide="category-row"]',
  'category-name': '[data-guide="category-name"]',
  'add-group': '[data-guide="add-group"]',
  'assigned-cell': '[data-guide="assigned-cell"]',
  available: '[data-guide="available"]',
  overspent: '[data-guide="available"][data-overspent="true"]',
  'move-form': '[data-guide="move-form"]',
  'target-card': '[data-guide="target-card"]',
  'target-button': '[data-guide="target-button"]',
  'pause-target': '[data-guide="pause-target"]',
  filters: '[data-guide="filters"]',
  'money-moves': '[data-guide="money-moves"]',
  undo: '[data-guide="undo"]',
  forecast: '[data-guide="forecast"]',
  privacy: '[data-guide="privacy"]',
  help: '[data-guide="help"]',
  'add-account': '[data-guide="add-account"]',
  'account-form': '[data-guide="account-form"]',
  'add-transaction': '[data-guide="add-transaction"]',
  'import-file': '[data-guide="import-file"]',
  'link-bank': '[data-guide="link-bank"]',
  'account-menu': '[data-guide="account-menu"]',
  'new-date': '[data-testid="new-transaction"] [data-testid="date"]',
  'new-payee': '[data-testid="new-transaction"] [data-testid="payee"]',
  repeat: '[data-guide="repeat"]',
  // Its date: a click on an empty Category opens the list instead
  'transaction-row':
    '[data-testid="transaction-table"] [data-guide="transaction-row"] [data-testid="date"]',
  'transaction-category': '[data-guide-picked] [data-testid="category"]',
  'selection-bar': '[data-guide="selection-bar"]',
  'insights-tabs': '[data-guide="insights-tabs"]',
  'insights-buffer': '[data-guide="insights-age-of-money"]',
  'insights-outlook': '[data-guide="insights-outlook"]',
  'switch-file': '[data-guide="switch-file"]',
  'connect-ai': '[data-guide="connect-ai"]',
  'backup-folder': '[data-guide="backup-folder"]',
  'quick-add': '[data-guide="quick-add"]',
  'phone-accounts': '[data-guide="phone-accounts"]',
  'phone-account-name': '[data-guide="phone-account-name"]',
  'phone-category': '[data-guide="category-name"]',
  'phone-overspent': '[data-guide="category-name"][data-overspent="true"]',
  'phone-move': '[data-guide="phone-move"]',
  'phone-hide-amounts': '[data-guide="phone-hide-amounts"]',
  'phone-undo': '[data-guide="phone-undo"]',
  'phone-bills': '[data-guide="phone-bills"]',
  'phone-import': '[data-guide="phone-import"]',
  'phone-reconcile': '[data-guide="phone-reconcile"]',
  reconcile: '[data-guide="reconcile"]',
  search: '[data-guide="search"]',
  filter: '[data-guide="filter"]',
  'view-options': '[data-guide="view-options"]',
  'next-month': '[data-guide="next-month"]',
  'months-shown': '[data-guide="months-shown"]',
  'usual-accounts': '[data-guide="usual-accounts"]',
  'add-rule': '[data-guide="add-rule"]',
  payees: '[data-guide="payees"]',
  'merge-payees': '[data-guide="merge-payees"]',
  'duplicate-payees': '[data-guide="duplicate-payees"]',
  'assign-pop-up': '[data-guide="assign-pop-up"]',
  'quick-add-form': '[data-guide="quick-add-form"]',
  'forecast-on': '[data-guide="forecast"][aria-checked="true"]',
  'forecast-leave': '[data-guide="forecast-leave"]',
  // Categories of the demo: two that every one has, and the big cost of each
  'demo-rainy-days': '[data-guide="available"][aria-label*="Rainy days"]',
  'demo-eating-out': '[data-guide="available"][aria-label*="Eating out"]',
  'phone-demo-eating-out':
    '[data-guide="category-name"][aria-label*="Eating out"]',
  'demo-lisbon': '[data-guide="category-row"]:has([aria-label*="Lisbon"])',
  'demo-rent': '[data-guide="category-row"]:has([aria-label*="Rent"])',
  'phone-demo-lisbon': '[data-guide="category-name"][aria-label*="Lisbon"]',
  'phone-demo-rent': '[data-guide="category-name"][aria-label*="Rent"]',
} as const;

export type GuideTarget = keyof typeof GUIDE_TARGETS;

export type ShowMeStep = {
  target: GuideTarget;
  text: string;
  /**
   * The screen it is on. 'account' is the first account's own screen.
   * Without one the step stays on the screen it is on.
   */
  go?:
    | '/budget'
    | '/more'
    | '/accounts'
    | '/settings/ai'
    | '/settings/general'
    | '/settings/rules'
    | '/settings/payees'
    | '/reports'
    | 'account';
  /** The Insights tab to open, with `go: '/reports'`. */
  tab?: 'breakdown' | 'age-of-money' | 'outlook';
  /** The user clicks the target themselves, which moves on. */
  isClick?: boolean;
  /** Something to do there, so the button to go on says Skip. */
  isTask?: boolean;
  /** What a click opens: with it open already, the step is passed over. */
  opens?: GuideTarget;
  /** Said instead when the target isn't there. */
  missing?: string;
};

export type ShowMeId = GuideId | 'tour' | `demo-${DemoStepId}`;

type ShowMeScripts = Partial<Record<ShowMeId, ShowMeStep[]>>;

/** The steps "Show me" walks through, for the guides that have them. */
export function useShowMeSteps(isPhone: boolean): ShowMeScripts {
  const { t } = useTranslation();
  const format = useFormat();
  // The demo of Nigeria pays its rent once a year; the other saves for a trip
  const isNaira = format.currency.code === 'NGN';

  const noAccount = t(
    'There is no account to show yet. Add one first, then try this again.',
  );
  const noTransactions = t(
    'There are no transactions here yet. Bring some in first, then try this again.',
  );
  const insightsTabs: ShowMeStep = {
    go: '/reports',
    tab: 'breakdown',
    target: 'insights-tabs',
    text: t('Each tab answers one question about your money.'),
  };
  const bufferTab: ShowMeStep = {
    go: '/reports',
    tab: 'age-of-money',
    target: 'insights-buffer',
    text: t('Buffer days has its own tab, with the number over time below it.'),
  };
  const outlookTab: ShowMeStep = {
    go: '/reports',
    tab: 'outlook',
    target: 'insights-outlook',
    text: t(
      'Outlook shows where your balance is heading, with a calendar of your bills below it.',
    ),
  };

  // On the line that is only there when some names look alike
  const alikePayees: ShowMeStep = {
    go: '/settings/payees',
    target: 'duplicate-payees',
    text: t('Some names look alike. Here you merge them, or keep them apart.'),
    missing: t(
      'When two names look like the same shop, a line above the list says so. Right now, none do.',
    ),
  };
  const bigCost = isNaira
    ? t(
        'Its target asks for {{part}} a month, so the whole {{whole}} is there when it is due. School fees and December work the same way.',
        {
          part: format(10_000_000, 'financial'),
          whole: format(120_000_000, 'financial'),
        },
      )
    : t(
        'Its target asks for {{part}} a month, so the whole {{whole}} is there before you leave. Presents and repairs work the same way.',
        {
          part: format(10_000, 'financial'),
          whole: format(120_000, 'financial'),
        },
      );
  const addRule: ShowMeStep = {
    go: '/settings/rules',
    target: 'add-rule',
    text: t(
      'This button makes a new rule. The ones GuapWise made itself are in the list below, from A to Z.',
    ),
  };

  if (isPhone) {
    const accountName: ShowMeStep = {
      go: 'account',
      target: 'phone-account-name',
      text: t('Tap the name of the account.'),
      isClick: true,
      missing: noAccount,
    };
    const unassigned: ShowMeStep = {
      go: '/budget',
      target: 'unassigned',
      text: t(
        'Money without a purpose yet. The aim is zero. When there is some, a Quick fill button here hands it out for you.',
      ),
    };
    const quickAdd: ShowMeStep = {
      go: '/budget',
      target: 'quick-add',
      text: t('Tap + to add a payment in a few seconds, wherever you are.'),
    };
    const phoneAmount: ShowMeStep = {
      target: 'available',
      text: t(
        'What this category can still spend. Tap the amount to give it more or less.',
      ),
      missing: t('Your categories will be listed here.'),
    };
    const phoneCategory: ShowMeStep = {
      go: '/budget',
      target: 'phone-category',
      text: t('Tap a category to open it.'),
      isClick: true,
      opens: 'phone-move',
      missing: t('There are no categories yet.'),
    };
    return {
      tour: [
        unassigned,
        phoneAmount,
        quickAdd,
        {
          target: 'phone-accounts',
          text: t('Your accounts and their transactions live here.'),
        },
        {
          target: 'help',
          text: t('Lost? The question mark has a guide for every screen.'),
        },
      ],
      'money-with-a-purpose': [unassigned, phoneAmount],
      'first-budget': [unassigned, phoneAmount],
      'weekly-five': [
        unassigned,
        {
          target: 'filters',
          text: t(
            'Overspent and Needs money show you what to look at this week.',
          ),
        },
      ],
      overspending: [
        {
          go: '/budget',
          target: 'phone-overspent',
          text: t('This category is overspent. Tap it.'),
          isClick: true,
          opens: 'phone-move',
          missing: t(
            'Good news: nothing is overspent. When it is, the amount turns red. Tap the category, then Cover.',
          ),
        },
        {
          target: 'phone-move',
          text: t('Cover lets you pick the category that gives the money.'),
        },
      ],
      'moving-money': [
        phoneCategory,
        {
          target: 'phone-move',
          text: t('Move takes money from here to another category.'),
        },
      ],
      targets: [
        phoneCategory,
        {
          target: 'target-button',
          text: t(
            'Here a category gets its target: how much, and by when. GuapWise works out the rest.',
          ),
        },
      ],
      'scheduled-bills': [
        {
          go: '/more',
          target: 'phone-bills',
          text: t('Payments that come back live here. Add yours with +.'),
        },
      ],
      'fixing-mistakes': [
        {
          go: '/more',
          target: 'phone-undo',
          text: t(
            'Undo takes back your last change. Once there is one, its arrow also sits at the top of every screen.',
          ),
        },
      ],
      'first-account': [
        {
          go: '/accounts',
          target: 'add-account',
          text: t('Tap + to add an account.'),
        },
      ],
      'import-file': [
        { ...accountName, opens: 'phone-import' },
        {
          target: 'phone-import',
          text: t(
            'This opens the files on your phone. You see every payment before anything is saved.',
          ),
        },
      ],
      reconcile: [
        { ...accountName, opens: 'phone-reconcile' },
        {
          target: 'phone-reconcile',
          text: t('Here you type the balance your bank shows.'),
        },
      ],
      rules: [addRule],
      payees: [
        {
          go: '/settings/payees',
          target: 'merge-payees',
          text: t(
            'Press Merge and tap every name of the same shop. Outside of that, a tap on a name changes it.',
          ),
        },
        alikePayees,
      ],
      'privacy-phone': [
        {
          go: '/more',
          target: 'phone-hide-amounts',
          text: t('This switch hides every amount until you turn it off.'),
        },
        quickAdd,
      ],
      insights: [insightsTabs],
      'buffer-days': [bufferTab],
      forecast: [outlookTab],
      'demo-place': [
        {
          go: '/budget',
          target: 'demo-rainy-days',
          text: t(
            'Tap the amount beside Rainy days. Then tap All that is left, and Save.',
          ),
          isClick: true,
        },
      ],
      'demo-later': [
        {
          go: '/budget',
          target: isNaira ? 'phone-demo-rent' : 'phone-demo-lisbon',
          text: isNaira
            ? t('This rent is paid once a year, all at once. Tap it.')
            : t('This trip is a big cost, months away. Tap it.'),
          isClick: true,
        },
        { target: 'target-button', text: bigCost },
      ],
      'demo-buy': [
        {
          go: '/budget',
          target: 'quick-add',
          text: t(
            'Tap +. Type an amount, tap a shop and save. Its category is filled in for you.',
          ),
          isClick: true,
        },
      ],
      'demo-move': [
        {
          go: '/budget',
          target: 'phone-demo-eating-out',
          text: t('Fewer dinners out this month? Tap Eating out.'),
          isClick: true,
          opens: 'phone-move',
        },
        {
          target: 'phone-move',
          text: t(
            'Tap here, then where the money should go. The pencil changes how much.',
          ),
          isClick: true,
        },
      ],
      'demo-ahead': [
        {
          ...outlookTab,
          text: t(
            'Your bills and your pay in the coming weeks, and what is left each evening. No surprises.',
          ),
        },
      ],
      'demo-insights': [
        {
          ...insightsTabs,
          text: t(
            'Afterwards you see where your money really went. Use it to plan next month a little better.',
          ),
        },
      ],
    };
  }

  const pickCategory: ShowMeStep = {
    go: '/budget',
    target: 'category-row',
    text: t('Click a category here, beside its name, to open its details.'),
    isClick: true,
    opens: 'target-button',
    missing: t('There are no categories yet. Add one on Budget first.'),
  };
  const targetButton: ShowMeStep = {
    target: 'target-button',
    text: t(
      'This is where a category gets its target. Fill in the amount and when it is due, and GuapWise works out the rest.',
    ),
  };
  const unassigned: ShowMeStep = {
    go: '/budget',
    target: 'unassigned',
    text: t(
      'This card shows the money that has no purpose yet. The aim is zero.',
    ),
  };
  const assign: ShowMeStep = {
    target: 'assign-button',
    text: t('Click here to hand it out.'),
    isClick: true,
    opens: 'assign-ways',
    missing: t(
      'Everything is assigned right now, so there is no Assign button. It comes back when new money arrives.',
    ),
  };
  const undo: ShowMeStep = {
    go: '/budget',
    target: 'undo',
    text: t('Undo takes back your last change. You also find it in accounts.'),
  };
  const addTransaction: ShowMeStep = {
    go: 'account',
    target: 'add-transaction',
    text: t('Click Add transaction. An empty row opens.'),
    isClick: true,
    opens: 'new-date',
    missing: noAccount,
  };
  const pickTransaction: ShowMeStep = {
    go: 'account',
    target: 'transaction-row',
    text: t('Click a transaction to select it.'),
    isClick: true,
    opens: 'selection-bar',
    missing: noTransactions,
  };

  return {
    tour: [
      unassigned,
      {
        target: 'budget-table',
        text: t(
          'These are your categories, each with a purpose. Available is what a category can still spend.',
        ),
        missing: t('Your categories will be listed below.'),
      },
      {
        target: 'add-account',
        text: t('Your accounts live in this sidebar. Add them here.'),
      },
      {
        target: 'quick-add',
        text: t('Adds a payment in a few seconds, from any screen.'),
      },
      {
        target: 'help',
        text: t(
          'Lost? Help has guides for the screen you are on, a word list, and answers for when you are stuck.',
        ),
      },
    ],
    'money-with-a-purpose': [
      unassigned,
      assign,
      {
        target: 'assign-ways',
        text: t(
          'Quick fill does many categories at once. By hand does one at a time.',
        ),
        missing: t(
          'When there is money to give, that button offers two ways: Quick fill does many categories at once, by hand does one at a time.',
        ),
      },
    ],
    categories: [
      {
        go: '/budget',
        target: 'add-group',
        text: t(
          'Add a group here. To add a category, use the + on a group row.',
        ),
      },
      {
        target: 'category-name',
        text: t(
          'Point at a name and press its pencil to rename, hide or delete the category.',
        ),
        missing: t('There are no categories yet.'),
      },
    ],
    overspending: [
      {
        go: '/budget',
        target: 'overspent',
        text: t('This category is overspent. Click the red amount.'),
        isClick: true,
        opens: 'move-form',
        missing: t(
          'Good news: nothing is overspent. When it is, the amount in the Available column turns red, and a click on it lets you cover it.',
        ),
      },
      {
        target: 'move-form',
        text: t(
          'Choose the category that gives the money, then press OK. Not now? Press Cancel.',
        ),
      },
    ],
    'buffer-days': [bufferTab],
    'money-for-later': [pickCategory, targetButton],
    'first-account': [
      {
        target: 'add-account',
        text: t('Click Add account.'),
        isClick: true,
        opens: 'account-form',
      },
      {
        target: 'account-form',
        text: t(
          'Follow the window: a name, the type, and the balance your bank shows today.',
        ),
      },
    ],
    'bring-transactions': [
      {
        go: 'account',
        target: 'add-transaction',
        text: t('Type a transaction yourself with this button.'),
        missing: noAccount,
      },
      {
        target: 'import-file',
        text: t('Or import a file you downloaded from your bank.'),
        missing: noAccount,
      },
      {
        target: 'link-bank',
        text: t('Or link the bank, so new payments arrive by themselves.'),
        missing: t(
          'Link bank shows up here when you use your own GuapWise server and the account is not linked yet.',
        ),
      },
    ],
    'import-file': [
      {
        go: 'account',
        target: 'import-file',
        text: t(
          'Choose the file here. You see every payment before anything is saved.',
        ),
        missing: noAccount,
      },
    ],
    'sort-transactions': [
      pickTransaction,
      {
        target: 'transaction-category',
        text: t('Now click its Category to choose what it was for.'),
      },
      {
        target: 'selection-bar',
        text: t(
          'With several selected, Categorize in this bar does them all at once.',
        ),
      },
    ],
    'first-budget': [
      unassigned,
      {
        target: 'assigned-cell',
        text: t(
          'Click an amount in the Assigned column and type what this category gets.',
        ),
        missing: t('Your categories will be listed below.'),
      },
      {
        target: 'available',
        text: t(
          'Available is what the category holds right now. Click it to move money.',
        ),
        missing: t('Your categories will be listed below.'),
      },
    ],
    'scheduled-bills': [
      addTransaction,
      {
        target: 'new-date',
        text: t('Click the date.'),
        isClick: true,
        opens: 'repeat',
      },
      {
        target: 'repeat',
        text: t(
          'Repeat turns this into a scheduled transaction. Press Escape to close the empty row again.',
        ),
      },
    ],
    reconcile: [
      {
        go: 'account',
        target: 'reconcile',
        text: t('Click here and type the balance your bank shows.'),
        missing: noAccount,
      },
    ],
    'weekly-five': [
      unassigned,
      {
        target: 'filters',
        text: t(
          'Overspent and Needs money show you what to look at this week.',
        ),
      },
    ],
    targets: [
      pickCategory,
      targetButton,
      {
        target: 'filters',
        text: t(
          'Needs money lists every category that is short of its target.',
        ),
      },
    ],
    'pause-target': [
      pickCategory,
      {
        target: 'pause-target',
        text: t('Switch this on to let the target rest for a month.'),
        missing: t(
          'This category has no target yet, so there is nothing to pause. With a target, the switch sits in this panel.',
        ),
      },
    ],
    'moving-money': [
      {
        go: '/budget',
        target: 'available',
        text: t('Click an amount in the Available column.'),
        isClick: true,
        opens: 'move-form',
        missing: t('There are no categories yet.'),
      },
      {
        target: 'move-form',
        text: t(
          'Choose how much and where it goes, then press OK. Just looking? Press Cancel.',
        ),
      },
      {
        target: 'money-moves',
        text: t('Everything you moved is listed here.'),
      },
      undo,
    ],
    'months-ahead': [
      {
        go: '/budget',
        target: 'next-month',
        text: t('This arrow goes to next month. Assign there as usual.'),
      },
      {
        target: 'months-shown',
        text: t('Or see two months side by side with this one.'),
        missing: t(
          'In a wider window, two buttons here show one or two months at once.',
        ),
      },
    ],
    transfers: [
      addTransaction,
      {
        target: 'new-payee',
        text: t(
          'As payee, choose your other account under Transfer To/From. Press Escape to close the empty row again.',
        ),
      },
    ],
    splitting: [
      pickTransaction,
      {
        target: 'transaction-category',
        text: t(
          'Click its Category. Split Transaction is at the bottom of the list.',
        ),
      },
    ],
    rules: [addRule],
    payees: [
      {
        go: '/settings/payees',
        target: 'payees',
        text: t(
          'Click a name to change it. To merge, tick the names of one shop and open the menu that appears.',
        ),
      },
      alikePayees,
    ],
    'find-payments': [
      {
        go: 'account',
        target: 'search',
        text: t('Type a shop, an amount or a word from the memo.'),
        missing: noAccount,
      },
      {
        target: 'filter',
        text: t('Filter combines conditions, such as category and amount.'),
        missing: noAccount,
      },
      {
        target: 'view-options',
        text: t('View chooses which dates the list shows.'),
        missing: noAccount,
      },
    ],
    'usual-accounts': [
      pickCategory,
      {
        target: 'usual-accounts',
        text: t('Choose the accounts that belong to this category here.'),
      },
    ],
    'pay-in-n': [
      pickTransaction,
      {
        target: 'selection-bar',
        text: t('Pay in N is in this bar, for payments going out.'),
      },
    ],
    refunds: [
      pickTransaction,
      {
        target: 'selection-bar',
        text: t('Refund is in this bar, for payments going out.'),
      },
    ],
    forecast: [
      {
        go: '/budget',
        target: 'forecast',
        text: t(
          'Switch it on to try things out on a copy. Your real budget stays as it is.',
        ),
      },
      outlookTab,
    ],
    insights: [insightsTabs],
    'privacy-phone': [
      {
        go: '/budget',
        target: 'privacy',
        text: t('The eye hides every amount. Click it again to show them.'),
      },
      {
        target: 'quick-add',
        text: t(
          'Adds a payment in a few seconds, from any screen. The Q key opens it too.',
        ),
      },
    ],
    switching: [
      {
        go: '/budget',
        target: 'switch-file',
        text: t(
          'The logo takes you to your list of budgets. Import file is on that screen.',
        ),
      },
    ],
    'fixing-mistakes': [
      undo,
      {
        go: 'account',
        target: 'account-menu',
        text: t('Unlink account is in this menu, for a linked account.'),
        missing: noAccount,
      },
    ],
    backups: [
      {
        go: '/settings/general',
        target: 'backup-folder',
        text: t(
          'Choose a folder here and GuapWise keeps a daily copy in it. Export, just above, saves one copy whenever you like.',
        ),
      },
    ],
    'connect-ai': [
      {
        go: '/settings/ai',
        target: 'connect-ai',
        text: t('Everything about your own AI is on this page.'),
      },
    ],
    'demo-place': [
      {
        go: '/budget',
        target: 'assign-button',
        text: t('This money has no purpose yet. Click here to give it one.'),
        isClick: true,
        opens: 'assign-pop-up',
      },
      {
        target: 'assign-by-hand',
        text: t(
          'Quick fill hands money out for you. This time, do it By hand.',
        ),
        isClick: true,
      },
      {
        target: 'assign-pop-up',
        text: t('Choose Rainy days, then press Assign.'),
        isTask: true,
      },
    ],
    'demo-later': [
      {
        go: '/budget',
        target: isNaira ? 'demo-rent' : 'demo-lisbon',
        text: isNaira
          ? t('This rent is paid once a year, all at once. Click it.')
          : t('This trip is a big cost, months away. Click it.'),
        isClick: true,
      },
      { target: 'target-card', text: bigCost },
    ],
    'demo-buy': [
      {
        target: 'quick-add',
        text: t('Click the gold button. It works from any screen.'),
        isClick: true,
        opens: 'quick-add-form',
      },
      {
        target: 'quick-add-form',
        text: t(
          'Type an amount, pick a shop and save. Its category is filled in for you.',
        ),
        isTask: true,
      },
    ],
    'demo-move': [
      {
        go: '/budget',
        target: 'demo-eating-out',
        text: t('Fewer dinners out this month? Click this amount.'),
        isClick: true,
        opens: 'move-form',
      },
      {
        target: 'move-form',
        text: t('Say how much and where it goes instead, then press OK.'),
        isTask: true,
      },
    ],
    'demo-ahead': [
      {
        ...outlookTab,
        text: t(
          'Your bills and your pay in the coming weeks, and what is left each evening. Forecast, above the budget, lets you try things out on a copy.',
        ),
      },
    ],
    'demo-insights': [
      {
        ...insightsTabs,
        text: t(
          'Afterwards you see where your money really went. Use it to plan next month a little better.',
        ),
      },
    ],
  };
}
