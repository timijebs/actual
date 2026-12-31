import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';

import type { GuideId, GuideLevelId } from './guideIds';
import * as basics from './texts/basics';
import * as everyday from './texts/everyday';
import * as features from './texts/features';
import * as method from './texts/method';
import * as setup from './texts/setup';
import * as switching from './texts/switching';

export const GUIDE_BODIES: Record<GuideId, ComponentType> = {
  'what-a-budget-is': basics.WhatABudgetIs,
  'money-by-purpose': basics.MoneyByPurpose,
  'four-kinds': basics.FourKinds,
  'cost-kinds': basics.CostKinds,
  accounts: basics.Accounts,
  'money-with-a-purpose': method.MoneyWithAPurpose,
  'only-real-money': method.OnlyRealMoney,
  categories: method.Categories,
  overspending: method.Overspending,
  'changing-the-plan': method.ChangingThePlan,
  'buffer-days': method.BufferDays,
  'money-for-later': method.MoneyForLater,
  'first-account': setup.FirstAccount,
  'bring-transactions': setup.BringTransactions,
  'import-file': everyday.ImportFile,
  'sort-transactions': setup.SortTransactions,
  'first-budget': setup.FirstBudget,
  'scheduled-bills': setup.ScheduledBills,
  reconcile: everyday.ReconcileGuide,
  'weekly-five': setup.WeeklyFive,
  targets: features.Targets,
  'pause-target': features.PauseTarget,
  'moving-money': features.MovingMoney,
  'months-ahead': everyday.MonthsAhead,
  transfers: features.Transfers,
  'credit-cards': everyday.CreditCards,
  splitting: features.Splitting,
  rules: everyday.Rules,
  payees: everyday.Payees,
  'find-payments': everyday.FindPayments,
  'usual-accounts': everyday.UsualAccounts,
  'pay-in-n': features.PayInN,
  refunds: features.RefundsGuide,
  loans: features.Loans,
  currencies: features.Currencies,
  investments: features.Investments,
  forecast: features.Forecast,
  insights: features.InsightsGuide,
  'privacy-phone': features.PrivacyPhone,
  'laptop-and-phone': everyday.LaptopAndPhone,
  'own-server': everyday.OwnServer,
  'bank-link-ends': features.BankLinkEnds,
  switching: switching.Switching,
  'fixing-mistakes': switching.FixingMistakes,
  backups: switching.BackupsGuide,
  'connect-ai': switching.ConnectAiGuide,
};

export type GuideInfo = {
  title: string;
  /** What the guide answers, in one line. */
  line: string;
  /** Other words people may search for. */
  words: string;
};

export function useGuideInfo(): Record<GuideId, GuideInfo> {
  const { t } = useTranslation();
  return {
    'what-a-budget-is': {
      title: t('What a budget is, and what it is not'),
      line: t('A plan for the money you have. Not a diet.'),
      words: t('begin start new beginner basics plan'),
    },
    'money-by-purpose': {
      title: t('Why plan money by purpose'),
      line: t('Your bank balance only tells half the story.'),
      words: t('envelope category balance why'),
    },
    'four-kinds': {
      title: t('The four kinds of money'),
      line: t('Money in, bills, everyday spending and saving.'),
      words: t('income bills spending saving types'),
    },
    'cost-kinds': {
      title: t('Fixed, variable and irregular costs'),
      line: t('Three sorts of costs, and how to plan each one.'),
      words: t('bills rent surprise yearly expenses'),
    },
    accounts: {
      title: t('Accounts: where your money lives'),
      line: t('Budget accounts, and accounts you only follow.'),
      words: t('tracking off budget type savings loan net worth'),
    },
    'money-with-a-purpose': {
      title: t('Give all your money a purpose'),
      line: t('Bring Unassigned down to zero.'),
      words: t(
        'assign unassigned zero based budgeting method assigned too much',
      ),
    },
    'only-real-money': {
      title: t('Plan only with money you have'),
      line: t('Not next pay day. What is there today.'),
      words: t('salary pay day future income expected'),
    },
    categories: {
      title: t('Categories: start small'),
      line: t('10 to 15 is plenty. Change them any time.'),
      words: t('group add rename merge delete hide emoji'),
    },
    overspending: {
      title: t('Overspent? What the red means'),
      line: t('Cover it from another category and carry on.'),
      words: t('red negative cover overspending minus'),
    },
    'changing-the-plan': {
      title: t('When life changes the plan'),
      line: t('Moving money around is not failing.'),
      words: t('month end new month carried over adjust close'),
    },
    'buffer-days': {
      title: t('Buffer days: how far ahead your money reaches'),
      line: t('The number that says how calm your month is.'),
      words: t('cushion pay cheque emergency ahead'),
    },
    'money-for-later': {
      title: t('Money for costs that come once in a while'),
      line: t('Yearly bills and gifts, in small pieces.'),
      words: t('insurance christmas yearly car repair date target irregular'),
    },
    'first-account': {
      title: t('Add your first account'),
      line: t('Copy the balance your bank shows today.'),
      words: t('starting balance new account reconcile wrong balance'),
    },
    'bring-transactions': {
      title: t('Bring in your transactions'),
      line: t('Link your bank, import a file, or type them.'),
      words: t('bank sync link import csv ofx qif file missing payments'),
    },
    'import-file': {
      title: t('Import a file from your bank'),
      line: t('Any bank, no link needed. On a computer or a phone.'),
      words: t('csv ofx qfx qif xml statement download export date format'),
    },
    'sort-transactions': {
      title: t('Sort transactions into categories'),
      line: t('Tell GuapWise what each payment was for.'),
      words: t('categorise categorize uncategorized inflow select many'),
    },
    'first-budget': {
      title: t('Make your first budget'),
      line: t('Bills first, then food, then the rest.'),
      words: t('assign columns spent activity available month'),
    },
    'scheduled-bills': {
      title: t('Scheduled bills'),
      line: t('Tell GuapWise once about rent and subscriptions.'),
      words: t('schedule upcoming repeat recurring subscription rent twice'),
    },
    reconcile: {
      title: t('Check your balance against your bank'),
      line: t('Reconcile, and what to do about a difference.'),
      words: t('reconcile wrong balance difference cleared lock match'),
    },
    'weekly-five': {
      title: t('The weekly five minutes'),
      line: t('Five small steps that keep it all working.'),
      words: t('habit routine check week behind'),
    },
    targets: {
      title: t('Targets'),
      line: t('Let GuapWise tell you what each category needs.'),
      words: t('goal needs money fund monthly yearly amount'),
    },
    'pause-target': {
      title: t('Pause a target in a tight month'),
      line: t('Skip it once, without deleting it.'),
      words: t('skip month cannot afford tight'),
    },
    'moving-money': {
      title: t('Move money between categories'),
      line: t('Click the Available amount. That is all.'),
      words: t('move cover undo money moves transfer category'),
    },
    'months-ahead': {
      title: t('Fill next month already'),
      line: t('Give spare money to the months to come.'),
      words: t('ahead future next month two months set aside later'),
    },
    transfers: {
      title: t('Transfers between your own accounts'),
      line: t('Not spending, not income: the same money, moved.'),
      words: t('savings move account pair payee'),
    },
    'credit-cards': {
      title: t('Credit cards'),
      line: t('Buying with one, paying it back, and old debt.'),
      words: t('card debt visa mastercard owe pay off balance'),
    },
    splitting: {
      title: t('Split one payment over several categories'),
      line: t('Groceries and a gift on one receipt.'),
      words: t('split share friends owe receipt'),
    },
    rules: {
      title: t('Rules: let GuapWise do the sorting'),
      line: t('If it looks like this, do that.'),
      words: t('automatic category rename learn condition action stage'),
    },
    payees: {
      title: t('Tidy up your payees'),
      line: t('Rename and merge the long names banks write.'),
      words: t('shop name merge rename duplicate learning'),
    },
    'find-payments': {
      title: t('Find a payment'),
      line: t('Search, filter, and choose which dates you see.'),
      words: t('search filter view look up old missing gone dates'),
    },
    'usual-accounts': {
      title: t('Which account pays for what'),
      line: t('A reminder beside each category, and what is still to move.'),
      words: t('accounts category card savings still to move where'),
    },
    'pay-in-n': {
      title: t('Pay in 3 or 4'),
      line: t('Keep track of what you still owe.'),
      words: t('klarna paypal instalments installments pay later'),
    },
    refunds: {
      title: t('Refunds'),
      line: t('Remember money that is on its way back.'),
      words: t('return money back shop refund due'),
    },
    loans: {
      title: t('Loans, and savings for a loan'),
      line: t('What you owe, and when you will be done.'),
      words: t('debt mortgage interest repay student car'),
    },
    currencies: {
      title: t('Accounts in other currencies'),
      line: t('Naira, dollars or pounds beside your own money.'),
      words: t('foreign exchange rate abroad dollar naira pound'),
    },
    investments: {
      title: t('Investments and live prices'),
      line: t('Let GuapWise follow what they are worth.'),
      words: t('shares stocks crypto funds etf holdings broker'),
    },
    forecast: {
      title: t('Forecast and the bills calendar'),
      line: t('Try out next month without touching your plan.'),
      words: t('future what if outlook calendar expected money'),
    },
    insights: {
      title: t('What each chart in Insights answers'),
      line: t('One question per tab.'),
      words: t('reports charts net worth spending graph'),
    },
    'privacy-phone': {
      title: t('Hide amounts, and GuapWise on your phone'),
      line: t(
        'The eye button, the home screen, and what to do if you lose one.',
      ),
      words: t(
        'privacy mobile iphone android install app eye device lost stolen sign out password',
      ),
    },
    'laptop-and-phone': {
      title: t('The same budget on laptop and phone'),
      line: t('How your devices share one budget.'),
      words: t(
        'sync sign in email code account devices two both share delete account sign out',
      ),
    },
    'own-server': {
      title: t('Your own GuapWise server'),
      line: t('What it is, what you get, and whether you need one.'),
      words: t('self host sync devices oracle administrator setup'),
    },
    'bank-link-ends': {
      title: t('When your bank link ends'),
      line: t('Reconnect in a minute. Nothing is lost.'),
      words: t('expired reconnect sync stopped renew'),
    },
    switching: {
      title: t('Coming from another budgeting app'),
      line: t('What things are called here, and bringing it over.'),
      words: t('import move migrate switch old app'),
    },
    'fixing-mistakes': {
      title: t('Fixing mistakes'),
      line: t('Nearly everything can be undone.'),
      words: t(
        'undo wrong delete duplicate unlink reconcile start again reset',
      ),
    },
    backups: {
      title: t('Keeping a copy of your budget'),
      line: t('A copy somewhere safe, so a lost laptop is not a lost budget.'),
      words: t(
        'backup back up export restore folder copy save lost browser data clear',
      ),
    },
    'connect-ai': {
      title: t('Your own AI, and receipts'),
      line: t('Let Claude or ChatGPT look at your budget.'),
      words: t('receipt photo claude chatgpt assistant scan'),
    },
  };
}

export type LevelInfo = { title: string; line: string };

export function useLevelInfo(): Record<GuideLevelId, LevelInfo> {
  const { t } = useTranslation();
  return {
    basics: {
      title: t('Money basics'),
      line: t('Never made a budget? Start here.'),
    },
    method: {
      title: t('How this way of budgeting works'),
      line: t('The few ideas everything else is built on.'),
    },
    setup: {
      title: t('Setting up GuapWise'),
      line: t('From an empty app to your first budget.'),
    },
    features: {
      title: t('What GuapWise can do'),
      line: t('Short guides, for when you need one.'),
    },
    switching: {
      title: t('Switching, and when something goes wrong'),
      line: t('Bringing a budget over, undoing things, and your own AI.'),
    },
  };
}
