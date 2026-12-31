import type { AccountFamily } from '#components/guapwise/accountTypes';

import type { GuideId } from './guideIds';

type Screen = {
  pathname: string;
  /** The open Insights tab. */
  tab?: string | null;
  /** On an account's own screen: what sort of account it is. */
  accountFamily?: AccountFamily | null;
  isForecast?: boolean;
};

/** The guides that fit the screen someone asks for help on, best first. */
export function guidesForScreen({
  pathname,
  tab,
  accountFamily,
  isForecast,
}: Screen): GuideId[] {
  if (isForecast) {
    return ['forecast', 'scheduled-bills', 'money-with-a-purpose'];
  }
  if (pathname.startsWith('/budget')) {
    return ['money-with-a-purpose', 'overspending', 'targets'];
  }
  if (pathname.startsWith('/reports')) {
    if (tab === 'age-of-money') return ['buffer-days', 'insights'];
    if (tab === 'outlook') return ['forecast', 'scheduled-bills', 'insights'];
    return ['insights', 'buffer-days'];
  }
  // Lists of several accounts: people come here to look for something
  if (
    /^\/accounts\/(all|onbudget|offbudget|closed|uncategorized)$/.test(pathname)
  ) {
    return pathname.endsWith('/uncategorized')
      ? ['sort-transactions', 'rules', 'find-payments']
      : ['find-payments', 'sort-transactions', 'accounts'];
  }
  if (/^\/accounts\/[^/]+/.test(pathname)) {
    if (accountFamily === 'loan') return ['loans', 'transfers', 'pay-in-n'];
    if (accountFamily === 'tracking') {
      return ['investments', 'currencies', 'accounts'];
    }
    return [
      'sort-transactions',
      'bring-transactions',
      'reconcile',
      'find-payments',
      'scheduled-bills',
    ];
  }
  if (pathname.startsWith('/accounts')) {
    return ['first-account', 'accounts', 'find-payments'];
  }
  if (pathname.startsWith('/transactions')) {
    return ['sort-transactions', 'splitting', 'transfers'];
  }
  if (pathname.startsWith('/categories')) {
    return ['sort-transactions', 'categories'];
  }
  if (pathname.endsWith('/schedules') || pathname.startsWith('/schedules/')) {
    return ['scheduled-bills', 'forecast'];
  }
  if (pathname.endsWith('/bank-sync') || pathname.startsWith('/bank-sync/')) {
    return ['bring-transactions', 'bank-link-ends', 'own-server'];
  }
  if (pathname === '/settings/ai') return ['connect-ai'];
  if (pathname === '/settings/general') {
    return ['laptop-and-phone', 'backups', 'privacy-phone'];
  }
  if (pathname === '/settings/install') {
    return ['privacy-phone', 'laptop-and-phone'];
  }
  // The old addresses, without /settings, lead to the same screens
  if (/^(\/settings)?\/rules(\/|$)/.test(pathname)) {
    return ['rules', 'payees', 'sort-transactions'];
  }
  if (/^(\/settings)?\/payees(\/|$)/.test(pathname)) {
    return ['payees', 'rules', 'sort-transactions'];
  }
  if (pathname.startsWith('/settings')) {
    return ['privacy-phone', 'currencies', 'connect-ai'];
  }
  return ['what-a-budget-is', 'money-with-a-purpose'];
}
