import React, { useState } from 'react';
import type { ComponentProps } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

import { isPreviewId } from '@actual-app/core/shared/transactions';
import type { IntegerAmount } from '@actual-app/core/shared/util';
import type {
  AccountEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';

import { PhoneIcon } from '#components/guapwise/phone/icons';
import {
  IconButton,
  Money,
  PAGE_SIDE,
  pressable,
} from '#components/guapwise/phone/ui';
import { gw } from '#components/guapwise/tokens';
import {
  formatIn,
  useFx,
  useFxAdjustment,
} from '#components/guapwise/useCurrency';
import { PullToRefresh } from '#components/mobile/PullToRefresh';
import { DisplayPayeeProvider } from '#hooks/useDisplayPayee';
import { useFormat } from '#hooks/useFormat';
import { SelectedProvider, useSelected } from '#hooks/useSelected';
import { useSheetValue } from '#hooks/useSheetValue';
import { useUrlParam } from '#hooks/useUrlParam';
import type { Binding, SheetNames } from '#spreadsheet';

import { TransactionList } from './TransactionList';
import { TransactionSearchInput } from './TransactionSearchInput';

type TransactionListWithBalancesProps = {
  isLoading: boolean;
  transactions: readonly TransactionEntity[];
  balance:
    | Binding<'account', 'onbudget-accounts-balance'>
    | Binding<'account', 'offbudget-accounts-balance'>
    | Binding<'account', 'closed-accounts-balance'>
    | Binding<SheetNames, 'uncategorized-balance'>
    | Binding<'category', 'balance'>
    | Binding<'account', 'balance'>
    | Binding<'account', 'accounts-balance'>;
  balanceCleared?:
    | Binding<'category', 'balanceCleared'>
    | Binding<'account', 'balanceCleared'>;
  balanceUncleared?:
    | Binding<'category', 'balanceUncleared'>
    | Binding<'account', 'balanceUncleared'>;
  showRunningBalances?: boolean;
  runningBalances?: Map<TransactionEntity['id'], IntegerAmount>;
  searchPlaceholder: string;
  onSearch: (searchText: string) => void;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  onOpenTransaction: (transaction: TransactionEntity) => void;
  onRefresh?: () => void;
  showMakeTransfer?: boolean;
  isReconciling?: boolean;
  onToggleTransactionCleared?: (transaction: TransactionEntity) => void;
  filtered?: boolean;
  /** GuapWise: what an empty list says when no search is on. */
  emptyReason?: ComponentProps<typeof TransactionList>['emptyReason'];
  /** GuapWise: the one account listed, which may hold another currency. */
  accountId?: AccountEntity['id'];
  /** GuapWise: for a total, which accounts it adds up. */
  includes?: (account: AccountEntity) => boolean;
};

export function TransactionListWithBalances({
  isLoading,
  transactions,
  balance,
  balanceCleared,
  balanceUncleared,
  showRunningBalances,
  runningBalances,
  searchPlaceholder = 'Search...',
  onSearch,
  isLoadingMore,
  onLoadMore,
  onOpenTransaction,
  onRefresh,
  showMakeTransfer = false,
  isReconciling = false,
  onToggleTransactionCleared,
  filtered = false,
  emptyReason,
  accountId,
  includes,
}: TransactionListWithBalancesProps) {
  const { t } = useTranslation();
  const currencyCode = useFx().currencyOf(accountId)?.code;
  const [isSearching, setIsSearching] = useState(false);
  const location = useLocation();
  const [searchParam, setSearchParam] = useUrlParam('search');
  const [isSearchOpen, setIsSearchOpen] = useState(() => !!searchParam);
  const [lastSearchParam, setLastSearchParam] = useState(searchParam);
  if (searchParam !== lastSearchParam) {
    setLastSearchParam(searchParam);
    if (searchParam) {
      // Going back or forward to a search: show what the list is narrowed to
      setIsSearchOpen(true);
    }
  }
  // What is still to come stays folded away: the list starts with today
  const [showUpcoming, setShowUpcoming] = useState(false);
  const upcoming = transactions.filter(
    each => isPreviewId(each.id) && !each.is_child,
  );
  const shown = showUpcoming
    ? transactions
    : transactions.filter(each => !isPreviewId(each.id));
  const selectedInst = useSelected('transactions', [...transactions], []);

  const toggleSearch = () => {
    if (isSearchOpen && isSearching) {
      // Closing the search shows everything again
      setIsSearching(false);
      setSearchParam('', { replace: true, state: location.state });
      onSearch('');
    }
    setIsSearchOpen(!isSearchOpen);
  };

  return (
    <DisplayPayeeProvider transactions={transactions}>
      <SelectedProvider instance={selectedInst}>
        <div
          style={{
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            padding: `4px ${PAGE_SIDE}px 8px`,
            color: gw.text,
            fontFamily: gw.font,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Balance
                balance={balance}
                accountId={accountId}
                currencyCode={currencyCode}
                includes={includes}
              />
              {balanceCleared && balanceUncleared && (
                <ClearedLine
                  balanceCleared={balanceCleared}
                  balanceUncleared={balanceUncleared}
                  currencyCode={currencyCode}
                  alwaysShow={isReconciling}
                />
              )}
              {filtered && (
                <div style={{ marginTop: 4, color: gw.gold, fontSize: 13 }}>
                  <Trans>Filters applied</Trans>
                </div>
              )}
            </div>
            <IconButton
              icon={isSearchOpen ? 'close' : 'search'}
              label={isSearchOpen ? t('Close search') : searchPlaceholder}
              aria-expanded={isSearchOpen}
              onClick={toggleSearch}
            />
          </div>
          {isSearchOpen && (
            <TransactionSearchInput
              placeholder={searchPlaceholder}
              onSearch={text => {
                setIsSearching(text !== '');
                onSearch(text);
              }}
              autoFocus={!isSearching}
            />
          )}
          {upcoming.length > 0 && (
            <UpcomingLine
              upcoming={upcoming}
              isOpen={showUpcoming}
              onToggle={() => setShowUpcoming(!showUpcoming)}
            />
          )}
        </div>
        <PullToRefresh
          isPullable={!isLoading && !!onRefresh}
          onRefresh={async () => onRefresh?.()}
          style={{
            '& .ptr__children': {
              display: 'flex',
            },
          }}
        >
          <TransactionList
            isLoading={isLoading}
            transactions={shown}
            showAccount={!accountId}
            showRunningBalances={showRunningBalances}
            runningBalances={runningBalances}
            isLoadingMore={isLoadingMore}
            onLoadMore={onLoadMore}
            onOpenTransaction={onOpenTransaction}
            emptyReason={isSearching || filtered ? 'filtered' : emptyReason}
            showMakeTransfer={showMakeTransfer}
            isReconciling={isReconciling}
            onToggleTransactionCleared={onToggleTransactionCleared}
          />
        </PullToRefresh>
      </SelectedProvider>
    </DisplayPayeeProvider>
  );
}

/** One line for everything still to come, late ones first in mind. */
function UpcomingLine({
  upcoming,
  isOpen,
  onToggle,
}: {
  upcoming: TransactionEntity[];
  isOpen: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const fx = useFx();
  // A preview keeps its schedule's status where a payment has its category
  const late = upcoming.filter(
    each => each.category === 'missed' && !each.forceUpcoming,
  ).length;
  const total = upcoming.reduce(
    (sum, each) => sum + fx.toBase(each.account, each.amount),
    0,
  );
  return (
    <button
      type="button"
      aria-expanded={isOpen}
      onClick={onToggle}
      className={pressable}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        minHeight: 48,
        padding: '0 14px',
        borderRadius: 16,
        background: gw.scheduledRow,
        fontSize: 15,
        fontWeight: 600,
      }}
    >
      <span style={{ color: gw.lilac }}>
        <PhoneIcon name="calendar" size={18} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        {t('{{number}} coming up', { number: upcoming.length })}
        {late > 0 && (
          <span style={{ color: gw.red }}>
            {' · '}
            {t('{{number}} late', { number: late })}
          </span>
        )}
      </span>
      <Money size={15} colour={gw.muted}>
        {format(total, 'financial')}
      </Money>
      <span style={{ color: gw.muted }}>
        <PhoneIcon name={isOpen ? 'up' : 'down'} size={16} weight={2.4} />
      </span>
    </button>
  );
}

function ClearedLine({
  balanceCleared,
  balanceUncleared,
  currencyCode,
  alwaysShow,
}: {
  balanceCleared: NonNullable<
    TransactionListWithBalancesProps['balanceCleared']
  >;
  balanceUncleared: NonNullable<
    TransactionListWithBalancesProps['balanceUncleared']
  >;
  currencyCode?: string;
  alwaysShow: boolean;
}) {
  const format = useFormat();
  const cleared = useSheetValue<'account' | 'category', 'balanceCleared'>(
    balanceCleared,
  );
  const uncleared = useSheetValue<'account' | 'category', 'balanceUncleared'>(
    balanceUncleared,
  );
  if (!uncleared && !alwaysShow) return null;
  const money = (value: number | null) =>
    currencyCode
      ? formatIn(value ?? 0, currencyCode)
      : format(value ?? 0, 'financial');

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        columnGap: 14,
        marginTop: 2,
        fontSize: 13,
        color: gw.muted,
      }}
    >
      <span>
        <Trans>Cleared</Trans>{' '}
        <Money size={13} data-testid="transactions-balance-cleared">
          {money(cleared)}
        </Money>
      </span>
      <span>
        <Trans>Not yet</Trans>{' '}
        <Money size={13} data-testid="transactions-balance-uncleared">
          {money(uncleared)}
        </Money>
      </span>
    </div>
  );
}

type BalanceProps = {
  balance: TransactionListWithBalancesProps['balance'];
  accountId?: AccountEntity['id'];
  currencyCode?: string;
  includes?: (account: AccountEntity) => boolean;
};

function Balance({ balance, accountId, currencyCode, includes }: BalanceProps) {
  const format = useFormat();
  const fx = useFx();
  const adjustment = useFxAdjustment(includes ?? (() => false));
  const stored = useSheetValue<'account', 'balance'>(
    // Every kind of balance is read the same way; only its name differs
    balance as Binding<'account', 'balance'>,
  );
  const value = Number(stored ?? 0) + adjustment;
  const text =
    stored == null
      ? '…' // Still being added up: 0.00 would be wrong
      : currencyCode
        ? formatIn(value, currencyCode)
        : format(value, 'financial');
  return (
    <>
      <div style={{ fontSize: 14, fontWeight: 500, color: gw.muted }}>
        <Trans>Balance</Trans>
      </div>
      <Money
        size={text.length > 12 ? 28 : 34}
        weight={700}
        colour={value < 0 ? gw.red : gw.text}
        style={{ letterSpacing: '-0.02em', lineHeight: 1.2 }}
        data-testid="transactions-balance"
      >
        {text}
      </Money>
      {currencyCode && accountId && (
        <div>
          <Money size={13} weight={400} colour={gw.muted}>
            {'≈ ' + format(fx.toBase(accountId, value), 'financial')}
          </Money>
        </div>
      )}
    </>
  );
}
