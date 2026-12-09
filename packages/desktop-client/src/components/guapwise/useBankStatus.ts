import { useTranslation } from 'react-i18next';

import {
  accountIdFromBankLinkKey,
  isBankLinkPrefKey,
  parseBankLink,
} from '@actual-app/core/shared/guapwise-bank-link';
import type { BankLinkInfo } from '@actual-app/core/shared/guapwise-bank-link';
import type { AccountEntity } from '@actual-app/core/types/models';

import { authorizeBank } from '#enablebanking';
import { useAccounts } from '#hooks/useAccounts';
import { useLanguage } from '#hooks/useLocale';
import { useDispatch, useSelector } from '#redux';

import { bankAccountStatus } from './bankStatus';
import type { BankAccountStatus } from './bankStatus';
import { useNow } from './useNow';

/** What was remembered about each linked account's bank link. */
export function useBankLinks(): Record<string, BankLinkInfo> {
  const synced = useSelector(state => state.prefs.synced);
  const links: Record<string, BankLinkInfo> = {};
  for (const [key, value] of Object.entries(synced)) {
    if (!isBankLinkPrefKey(key)) continue;
    const link = parseBankLink(value);
    if (link) links[accountIdFromBankLinkKey(key)] = link;
  }
  return links;
}

/** The status of one account's bank connection. */
export function useBankAccountStatus(
  account: Pick<
    AccountEntity,
    'id' | 'bank' | 'closed' | 'tombstone' | 'bank_sync_status'
  >,
): { status: BankAccountStatus; link: BankLinkInfo | null } {
  const links = useBankLinks();
  const isSyncing = useSelector(state =>
    state.account.accountsSyncing.includes(account.id),
  );
  const now = useNow();
  const link = links[account.id] ?? null;
  return {
    link,
    status: bankAccountStatus({ account, link, now, isSyncing }),
  };
}

export type BankAlert = {
  /** Bank name to show, such as "LCL". */
  bank: string;
  accountIds: string[];
  kind: 'soon' | 'stopped';
  /** Whole days left, for a link that is about to run out. */
  daysLeft: number;
};

/**
 * Banks that need reconnecting, the most urgent first. Accounts at the same
 * bank are one alert, because one approval renews them all.
 */
export function useBankAlerts(): BankAlert[] {
  const { data: accounts = [] } = useAccounts();
  const links = useBankLinks();
  const syncing = useSelector(state => state.account.accountsSyncing);
  const now = useNow();

  const byBank = new Map<string, BankAlert>();
  for (const account of accounts) {
    const link = links[account.id] ?? null;
    const status = bankAccountStatus({
      account,
      link,
      now,
      isSyncing: syncing.includes(account.id),
    });
    if (status.kind !== 'soon' && status.kind !== 'stopped') continue;

    const bank = link?.institution ?? account.name;
    const key = `${link?.country ?? ''}:${bank}`;
    const daysLeft = status.kind === 'soon' ? status.daysLeft : 0;
    const found = byBank.get(key);
    if (!found) {
      byBank.set(key, {
        bank,
        accountIds: [account.id],
        kind: status.kind,
        daysLeft,
      });
      continue;
    }
    found.accountIds.push(account.id);
    if (status.kind === 'stopped') found.kind = 'stopped';
    found.daysLeft = Math.min(found.daysLeft, daysLeft);
  }

  return [...byBank.values()].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'stopped' ? -1 : 1;
    return a.daysLeft - b.daysLeft;
  });
}

/** Words for the screens, so the sidebar, banner and header agree. */
export function useBankText() {
  const { t } = useTranslation();
  const language = useLanguage();

  function time(timestamp: number) {
    const date = new Date(timestamp);
    const clock = date.toLocaleTimeString(language, {
      hour: 'numeric',
      minute: '2-digit',
    });
    if (date.toDateString() === new Date().toDateString()) return clock;
    const day = date.toLocaleDateString(language, {
      day: 'numeric',
      month: 'short',
    });
    return `${day}, ${clock}`;
  }

  function day(iso: string) {
    return new Date(iso).toLocaleDateString(language, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }

  function inDays(days: number) {
    return days <= 1 ? t('tomorrow') : t('in {{days}} days', { days });
  }

  /** "Synced 14:02" for an account, or a note that it has not synced yet. */
  function syncedAt(lastSync: string | null | undefined) {
    const timestamp = parseInt(lastSync ?? '0', 10);
    return timestamp > 0
      ? t('Synced {{time}}', { time: time(timestamp) })
      : t('Not synced yet');
  }

  /** The hover text of the sidebar's status mark. */
  function tooltip(
    account: Pick<AccountEntity, 'last_sync'>,
    status: BankAccountStatus,
    link: BankLinkInfo | null,
  ) {
    const synced = syncedAt(account.last_sync);
    switch (status.kind) {
      case 'soon':
        return t('{{synced}} · link ends {{when}}, reconnect soon', {
          synced,
          when: inDays(status.daysLeft),
        });
      case 'stopped':
        return t('{{synced}} · stopped, reconnect to get new transactions', {
          synced,
        });
      case 'synced':
        return link
          ? t('{{synced}} · link valid until {{date}}', {
              synced,
              date: day(link.validUntil),
            })
          : synced;
      default:
        return synced;
    }
  }

  return { time, day, inDays, syncedAt, tooltip };
}

/**
 * Renews the bank link of an account in one go: the bank is already chosen,
 * and every account at that bank is paired with its old partner by IBAN.
 */
export function useReconnectBank() {
  const dispatch = useDispatch();
  const { data: accounts = [] } = useAccounts();
  const links = useBankLinks();

  return (accountId: string) => {
    const link = links[accountId];
    if (link?.institution && link.country) {
      const bank = { name: link.institution, country: link.country };
      const sameBank = accounts.filter(
        account =>
          !account.closed &&
          !account.tombstone &&
          account.account_sync_source === 'enableBanking' &&
          links[account.id]?.institution === bank.name &&
          links[account.id]?.country === bank.country,
      );
      const linkedLinks = Object.fromEntries(
        sameBank.flatMap(account => {
          const accountLink = links[account.id];
          return accountLink ? [[account.id, accountLink] as const] : [];
        }),
      );
      void authorizeBank(dispatch, accountId, {
        bank,
        accountIds: sameBank.map(account => account.id),
        links: linkedLinks,
      });
      return;
    }
    // Linked before GuapWise kept track: pick the bank once more.
    void authorizeBank(dispatch, accountId);
  };
}
