import React, { useState } from 'react';
import type { ComponentProps } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { SvgFilter } from '@actual-app/components/icons/v1';
import { Label } from '@actual-app/components/label';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { IntegerAmount } from '@actual-app/core/shared/util';
import type {
  AccountEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';

import { FinancialText } from '#components/FinancialText';
import {
  formatIn,
  useFx,
  useFxAdjustment,
} from '#components/guapwise/useCurrency';
import { PullToRefresh } from '#components/mobile/PullToRefresh';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { CellValue, CellValueText } from '#components/spreadsheet/CellValue';
import { DisplayPayeeProvider } from '#hooks/useDisplayPayee';
import { useFormat } from '#hooks/useFormat';
import { SelectedProvider, useSelected } from '#hooks/useSelected';
import { useSheetValue } from '#hooks/useSheetValue';
import type { Binding, SheetFields, SheetNames } from '#spreadsheet';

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
  const currencyCode = useFx().currencyOf(accountId)?.code;
  const [isSearching, setIsSearching] = useState(false);
  const selectedInst = useSelected('transactions', [...transactions], []);

  return (
    <DisplayPayeeProvider transactions={transactions}>
      <SelectedProvider instance={selectedInst}>
        <View
          style={{
            flexShrink: 0,
            marginTop: 10,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-evenly',
            }}
          >
            {balanceCleared && balanceUncleared ? (
              <BalanceWithCleared
                balance={balance}
                balanceCleared={balanceCleared}
                balanceUncleared={balanceUncleared}
                accountId={accountId}
                currencyCode={currencyCode}
                alwaysShowCleared={isReconciling}
              />
            ) : (
              <>
                <View style={{ flexBasis: '33%' }} />
                <Balance
                  balance={balance}
                  accountId={accountId}
                  currencyCode={currencyCode}
                  includes={includes}
                />
                <View
                  style={{
                    flexBasis: '33%',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {filtered && <AppliedFiltersChip />}
                </View>
              </>
            )}
          </View>
          <TransactionSearchInput
            placeholder={searchPlaceholder}
            onSearch={text => {
              setIsSearching(text !== '');
              onSearch(text);
            }}
          />
        </View>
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
            transactions={transactions}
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

function AppliedFiltersChip() {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: theme.pillBackgroundSelected,
        color: theme.pillTextSelected,
        borderRadius: 15,
        padding: '4px 10px',
      }}
    >
      <SvgFilter width={12} height={12} style={{ flexShrink: 0 }} />
      <Text size="small" style={{ fontWeight: 500 }}>
        <Trans>Filters applied</Trans>
      </Text>
    </View>
  );
}

const TransactionListBalanceCellValue = <
  FieldName extends SheetFields<'account'> | SheetFields<'category'>,
>(
  props: ComponentProps<
    typeof CellValue<
      FieldName extends SheetFields<'account'> ? 'account' : 'category',
      FieldName
    >
  >,
) => {
  return <CellValue {...props} />;
};

type BalanceWithClearedProps = {
  balanceUncleared: NonNullable<
    TransactionListWithBalancesProps['balanceUncleared']
  >;
  balanceCleared: NonNullable<
    TransactionListWithBalancesProps['balanceCleared']
  >;
  balance: TransactionListWithBalancesProps['balance'];
  alwaysShowCleared?: boolean;
  accountId?: AccountEntity['id'];
  currencyCode?: string;
};

function BalanceWithCleared({
  balanceUncleared,
  balanceCleared,
  balance,
  alwaysShowCleared = false,
  accountId,
  currencyCode,
}: BalanceWithClearedProps) {
  const { t } = useTranslation();
  const unclearedAmount = useSheetValue<
    'account' | 'category',
    'balanceUncleared'
  >(balanceUncleared);
  const formatter = currencyCode
    ? (value: number | null) => formatIn(value ?? 0, currencyCode)
    : undefined;
  const showCleared = !!unclearedAmount || alwaysShowCleared;

  return (
    <>
      <View
        style={{
          display: !showCleared ? 'none' : undefined,
          flexBasis: '33%',
        }}
      >
        <Label
          title={t('Cleared')}
          style={{ textAlign: 'center', fontSize: 12 }}
        />
        <TransactionListBalanceCellValue
          binding={balanceCleared}
          type="financial"
        >
          {props => (
            <CellValueText
              {...props}
              formatter={formatter}
              style={{
                fontSize: 12,
                textAlign: 'center',
                fontWeight: '500',
              }}
              data-testid="transactions-balance-cleared"
            />
          )}
        </TransactionListBalanceCellValue>
      </View>
      <Balance
        balance={balance}
        accountId={accountId}
        currencyCode={currencyCode}
      />
      <View
        style={{
          display: !showCleared ? 'none' : undefined,
          flexBasis: '33%',
        }}
      >
        <Label
          title={t('Uncleared')}
          style={{ textAlign: 'center', fontSize: 12 }}
        />
        <TransactionListBalanceCellValue
          binding={balanceUncleared}
          type="financial"
        >
          {props => (
            <CellValueText
              {...props}
              formatter={formatter}
              style={{
                fontSize: 12,
                textAlign: 'center',
                fontWeight: '500',
              }}
              data-testid="transactions-balance-uncleared"
            />
          )}
        </TransactionListBalanceCellValue>
      </View>
    </>
  );
}

type BalanceProps = {
  balance: TransactionListWithBalancesProps['balance'];
  accountId?: AccountEntity['id'];
  currencyCode?: string;
  includes?: (account: AccountEntity) => boolean;
};

function Balance({ balance, accountId, currencyCode, includes }: BalanceProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const fx = useFx();
  const adjustment = useFxAdjustment(includes ?? (() => false));
  return (
    <View style={{ flexBasis: '33%' }}>
      <Label title={t('Balance')} style={{ textAlign: 'center' }} />
      <TransactionListBalanceCellValue binding={balance} type="financial">
        {props => {
          const value = (props.value ?? 0) + adjustment;
          return (
            <>
              <CellValueText
                {...props}
                value={value}
                formatter={
                  props.value == null
                    ? () => '…' // Still being added up: 0.00 would be wrong
                    : currencyCode
                      ? () => formatIn(value, currencyCode)
                      : undefined
                }
                style={{
                  fontSize: 18,
                  textAlign: 'center',
                  fontWeight: '500',
                  color:
                    value < 0
                      ? theme.numberNegative
                      : value > 0
                        ? theme.numberPositive
                        : theme.numberNeutral,
                }}
                data-testid="transactions-balance"
              />
              {currencyCode && accountId && (
                <PrivacyFilter>
                  <FinancialText
                    style={{
                      fontSize: 12,
                      textAlign: 'center',
                      color: theme.pageTextSubdued,
                    }}
                  >
                    {'≈ ' + format(fx.toBase(accountId, value), 'financial')}
                  </FinancialText>
                </PrivacyFilter>
              )}
            </>
          );
        }}
      </TransactionListBalanceCellValue>
    </View>
  );
}
