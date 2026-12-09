import {
  bankLinkDaysLeft,
  bankLinkState,
} from '@actual-app/core/shared/guapwise-bank-link';
import type { BankLinkInfo } from '@actual-app/core/shared/guapwise-bank-link';
import type { AccountEntity } from '@actual-app/core/types/models';

import { isAccountFailedSync } from '#accounts/syncStatus';

/** What a linked account's bank connection looks like right now. */
export type BankAccountStatus =
  | { kind: 'none' }
  | { kind: 'syncing' }
  | { kind: 'synced' }
  /** The link runs out soon: reconnect before it does. */
  | { kind: 'soon'; daysLeft: number }
  /** The link ran out, or the bank refused it: reconnect to continue. */
  | { kind: 'stopped' }
  /** The last sync failed for another reason (bank busy, offline, ...). */
  | { kind: 'error' };

export function bankAccountStatus({
  account,
  link,
  now,
  isSyncing,
}: {
  account: Pick<
    AccountEntity,
    'bank' | 'closed' | 'tombstone' | 'bank_sync_status'
  >;
  link: BankLinkInfo | null;
  now: Date;
  isSyncing: boolean;
}): BankAccountStatus {
  if (!account.bank || account.closed || account.tombstone) {
    return { kind: 'none' };
  }
  if (isSyncing) {
    return { kind: 'syncing' };
  }

  const state = link ? bankLinkState(link, now) : null;
  if (state === 'expired' || account.bank_sync_status === 'reauth-required') {
    return { kind: 'stopped' };
  }
  if (isAccountFailedSync(account)) {
    return { kind: 'error' };
  }
  if (link && state === 'soon') {
    return { kind: 'soon', daysLeft: bankLinkDaysLeft(link, now) };
  }
  return { kind: 'synced' };
}

/** Whether the status asks the user to reconnect the bank. */
export function needsReconnect(status: BankAccountStatus) {
  return status.kind === 'soon' || status.kind === 'stopped';
}
