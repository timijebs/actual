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
  if (/^\/accounts\/[^/]+/.test(pathname)) {
    if (accountFamily === 'loan') return ['loans', 'transfers', 'pay-in-n'];
    if (accountFamily === 'tracking') {
      return ['investments', 'currencies', 'accounts'];
    }
    return ['sort-transactions', 'bring-transactions', 'scheduled-bills'];
  }
  if (pathname.startsWith('/accounts')) {
    return ['first-account', 'accounts', 'sort-transactions'];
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
    return ['bring-transactions', 'bank-link-ends'];
  }
  if (pathname === '/settings/ai') return ['connect-ai'];
  if (pathname === '/settings/general') return ['backups', 'privacy-phone'];
  if (pathname === '/settings/install') return ['privacy-phone'];
  if (pathname.startsWith('/payees') || pathname.startsWith('/rules')) {
    return ['sort-transactions', 'transfers'];
  }
  if (pathname.startsWith('/settings')) {
    return ['privacy-phone', 'currencies', 'connect-ai'];
  }
  return ['what-a-budget-is', 'money-with-a-purpose'];
}
