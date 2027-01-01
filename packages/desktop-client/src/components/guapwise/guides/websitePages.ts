import type { GuideId } from './guideIds';

/** A page of the website that isn't one of the app's guides. */
export type WebsitePage = {
  id: string;
  title: string;
  /** What the page answers, in one line. */
  line: string;
  /** Other words people may search for. */
  words: string;
};

/**
 * "Everything about GuapWise". The texts are in `websitePages/<id>.html`, except the
 * server steps: those are docs/guapwise/own-server-guide.md.
 */
export const WEBSITE_PAGES: readonly WebsitePage[] = [
  {
    id: 'everything',
    title: 'Everything GuapWise does',
    line: 'Every feature in a few words, most with a picture.',
    words: 'features list overview documentation tour pictures screenshots',
  },
  {
    id: 'budget-numbers',
    title: 'What every number on Budget means',
    line: 'One picture of the main screen, explained.',
    words: 'assigned spent available unassigned columns colours ring screen',
  },
  {
    id: 'browser-or-server',
    title: 'In your browser, or on your own server?',
    line: 'The two ways to have GuapWise, and what each one can do.',
    words: 'difference versions self host sync bank free install which',
  },
  {
    id: 'your-data',
    title: 'Where your budget is kept, and who can see it',
    line: 'On your device or your server. Not with me.',
    words: 'privacy security safe password encryption cookies tracking storage',
  },
  {
    id: 'server-setup',
    title: 'Set up your own server, step by step',
    line: 'From nothing to bank payments that arrive by themselves.',
    words: 'oracle duckdns docker enable banking key ssh backup update restore',
  },
  {
    id: 'not-yet',
    title: "What GuapWise can't do yet",
    line: 'Better to know before you start.',
    words: 'missing limits limitations app store language partner bugs',
  },
];

/** The word list and the answers for when you're stuck, as in the app. */
export const HELP_PAGES = {
  stuck: {
    id: 'stuck',
    title: "I'm stuck",
    line: 'Find what you see, and what to do about it.',
    words: 'problem wrong help error',
  },
  words: {
    id: 'words',
    title: 'What the words mean',
    line: 'Every word GuapWise uses, in one line each.',
    words: 'glossary dictionary terms',
  },
} satisfies Record<string, WebsitePage>;

export type Picture = {
  /** In home-page/guides/pictures/. */
  file: string;
  alt: string;
};

/**
 * Pictures beside the guides, of the made-up budget from the demo.
 * scripts/guapwise/guide-pictures.mjs takes them again after a change of
 * design.
 */
export const PICTURES: Partial<
  Record<GuideId, { laptop?: Picture; phone?: Picture }>
> = {
  'money-by-purpose': {
    laptop: {
      file: 'purposes.webp',
      alt: 'Groceries, Eating out, Coffee, Films and gigs, Clothes: each with its own money',
    },
  },
  'money-with-a-purpose': {
    laptop: { file: 'assign.webp', alt: 'The Assign button and Quick fill' },
    phone: {
      file: 'phone-assign.webp',
      alt: 'Giving Rainy days the last €37.07',
    },
  },
  categories: {
    laptop: {
      file: 'budget.webp',
      alt: 'Categories in groups: Every month, Day to day, Later on',
    },
    phone: { file: 'phone-budget.webp', alt: 'The Budget screen on a phone' },
  },
  overspending: {
    laptop: {
      file: 'overspent.webp',
      alt: 'Films and gigs is €155.03 overspent, and Groceries covers it',
    },
  },
  'buffer-days': {
    laptop: {
      file: 'buffer-days.webp',
      alt: 'Buffer days going up from 52 to 100 in six months',
    },
  },
  'money-for-later': {
    laptop: {
      file: 'target.webp',
      alt: 'A target of €1,200 by 30 June, with €700 saved',
    },
    phone: {
      file: 'phone-target.webp',
      alt: 'A target of €1,200 by 30 June, with €700 saved',
    },
  },
  'first-account': {
    laptop: {
      file: 'add-account.webp',
      alt: 'Add account: name, type, currency and balance',
    },
    phone: {
      file: 'phone-accounts.webp',
      alt: 'The Accounts screen, with + at the top',
    },
  },
  'import-file': {
    laptop: {
      file: 'import.webp',
      alt: 'Four payments from a bank file, before they are imported',
    },
  },
  'sort-transactions': {
    phone: {
      file: 'phone-account.webp',
      alt: 'An account with its payments, each with its category',
    },
  },
  'first-budget': {
    laptop: {
      file: 'budget.webp',
      alt: 'The Budget screen: Assigned, Spent and Available for each category',
    },
    phone: { file: 'phone-budget.webp', alt: 'The Budget screen on a phone' },
  },
  'scheduled-bills': {
    laptop: {
      file: 'bills.webp',
      alt: 'Scheduled transactions at the top of the account',
    },
    phone: { file: 'phone-bill.webp', alt: 'Bills and repeats, by date' },
  },
  reconcile: {
    laptop: {
      file: 'reconcile.webp',
      alt: 'Reconcile asks what your bank says is in the account',
    },
  },
  targets: {
    laptop: {
      file: 'target-form.webp',
      alt: 'A monthly target of €280 for Groceries',
    },
    phone: {
      file: 'phone-target.webp',
      alt: 'The target of a category, 58% there',
    },
  },
  'moving-money': {
    laptop: { file: 'move.webp', alt: 'Moving €20 from Eating out to Clothes' },
    phone: {
      file: 'phone-move.webp',
      alt: 'Move from Eating out: tap where the money goes',
    },
  },
  rules: {
    laptop: {
      file: 'rule.webp',
      alt: 'When the payee is City cinema, use Films and gigs',
    },
  },
  'find-payments': {
    laptop: { file: 'search.webp', alt: 'Searching all accounts for cinema' },
  },
  'pay-in-n': {
    laptop: {
      file: 'pay-in-n.webp',
      alt: '€120 split into four payments of €30, each with its date',
    },
  },
  refunds: {
    laptop: {
      file: 'refund.webp',
      alt: 'Marking a payment as a refund to expect',
    },
  },
  loans: {
    laptop: {
      file: 'loan.webp',
      alt: 'A student loan of €6,000, paid off in January 2032',
    },
  },
  currencies: {
    laptop: {
      file: 'currency.webp',
      alt: "Adding an account in naira, with today's rate",
    },
  },
  investments: {
    laptop: {
      file: 'investments.webp',
      alt: 'Two made-up investments with their value and the rise or fall of the day',
    },
  },
  forecast: {
    laptop: {
      file: 'forecast.webp',
      alt: 'February in forecast mode, with €1,800 of expected money',
    },
  },
  insights: {
    laptop: {
      file: 'insights.webp',
      alt: 'Where it went: spending of six months by category',
    },
  },
  'privacy-phone': {
    laptop: {
      file: 'hidden.webp',
      alt: 'The Budget screen with hidden amounts',
    },
    phone: {
      file: 'phone-add-payment.webp',
      alt: 'Adding €14.50 at the sushi counter: €215.08 left in Eating out',
    },
  },
};
