import { useTranslation } from 'react-i18next';

import type { GuideId } from './guideIds';

export type WordInfo = { word: string; meaning: string; guide: GuideId };

/** The glossary: every word GuapWise uses in its own way, in one line. */
export function useWords(): WordInfo[] {
  const { t, i18n } = useTranslation();
  const words: WordInfo[] = [
    {
      word: t('Account'),
      meaning: t(
        'A place that holds money or a debt: bank, cash, savings, loan.',
      ),
      guide: 'accounts',
    },
    {
      word: t('Activity'),
      meaning: t('What went out of a category, or back in, this month.'),
      guide: 'first-budget',
    },
    {
      word: t('Assign'),
      meaning: t('Give money to a category.'),
      guide: 'money-with-a-purpose',
    },
    {
      word: t('Available'),
      meaning: t('What a category holds right now. Check it before you spend.'),
      guide: 'first-budget',
    },
    {
      word: t('Backup'),
      meaning: t(
        'A copy of your whole budget, kept somewhere else in case this device is lost.',
      ),
      guide: 'backups',
    },
    {
      word: t('Budget account'),
      meaning: t(
        'An account whose money you plan with, such as your current account.',
      ),
      guide: 'accounts',
    },
    {
      word: t('Buffer days'),
      meaning: t(
        'How many days your money waits, on average, before you spend it.',
      ),
      guide: 'buffer-days',
    },
    {
      word: t('Carried over'),
      meaning: t('What a category still had at the end of last month.'),
      guide: 'changing-the-plan',
    },
    {
      word: t('Category'),
      meaning: t('A purpose for money, such as Rent or Holiday.'),
      guide: 'categories',
    },
    {
      word: t('Cleared'),
      meaning: t('Your bank has this payment too.'),
      guide: 'reconcile',
    },
    {
      word: t('Cover'),
      meaning: t('Move money into a category that is in the red.'),
      guide: 'overspending',
    },
    {
      word: t('Forecast'),
      meaning: t('A trial copy of your budget, to plan with money you expect.'),
      guide: 'forecast',
    },
    {
      word: t('Holdings'),
      meaning: t(
        'What an investment account holds: shares, funds, coins and cash.',
      ),
      guide: 'investments',
    },
    {
      word: t('Inflow'),
      meaning: t('Money coming in. It lands in Unassigned.'),
      guide: 'sort-transactions',
    },
    {
      word: t('Memo'),
      meaning: t('Your own note on a payment.'),
      guide: 'find-payments',
    },
    {
      word: t('Money moves'),
      meaning: t('The list of money you moved between categories.'),
      guide: 'moving-money',
    },
    {
      word: t('Needs money'),
      meaning: t('A category that has less than its target asks for.'),
      guide: 'targets',
    },
    {
      word: t('Net worth'),
      meaning: t('Everything you own minus everything you owe.'),
      guide: 'insights',
    },
    {
      word: t('Outlook'),
      meaning: t('A chart and calendar of the bills and pay still to come.'),
      guide: 'forecast',
    },
    {
      word: t('Overspent'),
      meaning: t('More went out of a category than it held. It shows in red.'),
      guide: 'overspending',
    },
    {
      word: t('Pause'),
      meaning: t('Let a target rest for one month.'),
      guide: 'pause-target',
    },
    {
      word: t('Pay in N'),
      meaning: t('A purchase you pay in parts, such as in 3 or 4 payments.'),
      guide: 'pay-in-n',
    },
    {
      word: t('Payee'),
      meaning: t('Who you paid, or who paid you.'),
      guide: 'payees',
    },
    {
      word: t('Quick fill'),
      meaning: t(
        'Assign to many categories at once, from targets or past months.',
      ),
      guide: 'first-budget',
    },
    {
      word: t('Reconcile'),
      meaning: t('Check that an account shows the same balance as your bank.'),
      guide: 'reconcile',
    },
    {
      word: t('Rule'),
      meaning: t(
        'An instruction such as: if the payee is Spotify, use Subscriptions.',
      ),
      guide: 'rules',
    },
    {
      word: t('Scheduled transaction'),
      meaning: t('A payment you know is coming, once or again and again.'),
      guide: 'scheduled-bills',
    },
    {
      word: t('Server'),
      meaning: t(
        'A small computer that is always on and keeps your budget for all your devices.',
      ),
      guide: 'own-server',
    },
    {
      word: t('Set aside for later months'),
      meaning: t('Money you already gave to a month that is still to come.'),
      guide: 'months-ahead',
    },
    {
      word: t('Target'),
      meaning: t('How much a category should get, and by when.'),
      guide: 'targets',
    },
    {
      word: t('Tracking account'),
      meaning: t(
        'An account you follow but do not budget from, such as a house or shares.',
      ),
      guide: 'accounts',
    },
    {
      word: t('Transfer'),
      meaning: t('Money moving between two of your own accounts.'),
      guide: 'transfers',
    },
    {
      word: t('Unassigned'),
      meaning: t('Money that has no purpose yet. Aim for zero.'),
      guide: 'money-with-a-purpose',
    },
    {
      word: t('What my month costs'),
      meaning: t(
        'The card on Budget that adds up all your targets for the month.',
      ),
      guide: 'targets',
    },
  ];
  return words.sort((a, b) => a.word.localeCompare(b.word, i18n.language));
}
