import React from 'react';
import { useTranslation } from 'react-i18next';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { q } from '@actual-app/core/shared/query';
import type { Query } from '@actual-app/core/shared/query';
import { getScheduledAmount } from '@actual-app/core/shared/schedules';
import { isPreviewId } from '@actual-app/core/shared/transactions';
import type { AccountEntity } from '@actual-app/core/types/models';

import { FinancialText } from '#components/FinancialText';
import { AccountTypeBar } from '#components/guapwise/LoanPlanner';
import {
  formatIn,
  useFx,
  useFxQueryAdjustment,
} from '#components/guapwise/useCurrency';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useCachedSchedules } from '#hooks/useCachedSchedules';
import { useFormat } from '#hooks/useFormat';
import { useSelectedItems } from '#hooks/useSelected';
import { useSheetValue } from '#hooks/useSheetValue';

type DetailedBalanceProps = {
  name: string;
  balance: number;
  isExactBalance?: boolean;
  /** GuapWise: the account's own currency, when not the budget's. */
  currencyCode?: string;
};

function DetailedBalance({
  name,
  balance,
  isExactBalance = true,
  currencyCode,
}: DetailedBalanceProps) {
  const format = useFormat();
  return (
    <Text
      style={{
        borderRadius: 4,
        padding: '4px 6px',
        color: theme.pillText,
        backgroundColor: theme.pillBackground,
      }}
    >
      {name}{' '}
      <PrivacyFilter>
        <FinancialText style={{ fontWeight: 600 }}>
          {!isExactBalance && '~ '}
          {currencyCode
            ? formatIn(balance, currencyCode)
            : format(balance, 'financial')}
        </FinancialText>
      </PrivacyFilter>
    </Text>
  );
}

type SelectedBalanceProps = {
  selectedItems: Set<string>;
  account?: AccountEntity;
};

export function SelectedBalance({
  selectedItems,
  account,
}: SelectedBalanceProps) {
  const { t } = useTranslation();
  const fx = useFx();

  const name = `selected-balance-${[...selectedItems].join('-')}`;

  const rows = useSheetValue<'balance', `selected-transactions-${string}`>({
    name: name as `selected-transactions-${string}`,
    query: q('transactions')
      .filter({
        id: { $oneof: [...selectedItems] },
        parent_id: { $oneof: [...selectedItems] },
      })
      .select('id'),
  });
  const ids = new Set((rows || []).map((r: { id: string }) => r.id));

  const finalIds = [...selectedItems].filter(id => !ids.has(id));
  const selectedQuery = q('transactions')
    .filter({ id: { $oneof: finalIds } })
    .options({ splits: 'all' })
    .calculate({ $sum: '$amount' });
  let balance = useSheetValue<'balance', `selected-balance-${string}`>({
    name: (name + '-sum') as `selected-balance-${string}`,
    query: selectedQuery,
  });
  // GuapWise: over several accounts, the ones in another currency count in
  // the budget's currency.
  const adjustment = useFxQueryAdjustment(account ? null : selectedQuery);

  let scheduleBalance = 0;

  const { isLoading, schedules = [] } = useCachedSchedules();

  if (isLoading) {
    return null;
  }

  let isExactBalance = true;

  for (const id of [...selectedItems].filter(isPreviewId)) {
    // Preview IDs are in the format `preview/<schedule_id>/<date>`
    const scheduleId = id.slice(8).split('/')[0];
    const schedule = schedules.find(s => s.id === scheduleId);
    if (schedule) {
      // If a schedule is `between X and Y` then we calculate the average
      if (schedule._amountOp === 'isbetween') {
        isExactBalance = false;
      }

      if (!account || account.id === schedule._account) {
        scheduleBalance += getScheduledAmount(schedule._amount);
      } else {
        scheduleBalance -= getScheduledAmount(schedule._amount);
      }
    }
  }

  if (typeof balance !== 'number' && !scheduleBalance) {
    return null;
  } else {
    balance = (balance ?? 0) + adjustment + scheduleBalance;
  }

  return (
    <DetailedBalance
      name={t('Selected balance:')}
      balance={balance}
      isExactBalance={isExactBalance}
      currencyCode={fx.currencyOf(account?.id)?.code}
    />
  );
}

type FilteredBalanceProps = {
  filteredAmount?: number | null;
  filteredQuery?: Query;
  account?: AccountEntity;
};

function FilteredBalance({
  filteredAmount,
  filteredQuery,
  account,
}: FilteredBalanceProps) {
  const { t } = useTranslation();
  const fx = useFx();
  const adjustment = useFxQueryAdjustment(
    account ? null : (filteredQuery ?? null),
  );

  return (
    <DetailedBalance
      name={t('Filtered balance:')}
      balance={(filteredAmount ?? 0) + adjustment}
      isExactBalance
      currencyCode={fx.currencyOf(account?.id)?.code}
    />
  );
}

type BalanceTileProps = {
  label: string;
  /** Null while it is being added up. */
  amount: number | null;
  isMain?: boolean;
  /** GuapWise: the account's own currency, when not the budget's. */
  currencyCode?: string;
  /** GuapWise: the amount in the budget's currency, shown under it. */
  inBudgetCurrency?: number;
};

/** One amount in the Cleared + Uncleared = Working strip. */
function BalanceTile({
  label,
  amount,
  isMain = false,
  currencyCode,
  inBudgetCurrency,
}: BalanceTileProps) {
  const format = useFormat();
  return (
    <View
      style={{
        padding: '8px 14px',
      }}
    >
      <PrivacyFilter>
        <FinancialText
          style={{
            fontSize: isMain ? 20 : 17,
            fontWeight: 800,
            color:
              (amount ?? 0) < 0
                ? theme.numberNegative
                : (amount ?? 0) > 0
                  ? theme.numberPositive
                  : theme.pageTextSubdued,
          }}
        >
          {amount == null
            ? '…'
            : currencyCode
              ? formatIn(amount, currencyCode)
              : format(amount, 'financial')}
        </FinancialText>
      </PrivacyFilter>
      <Text
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: theme.pageTextSubdued,
        }}
      >
        {label}
        {inBudgetCurrency != null && (
          <>
            {' · '}
            <PrivacyFilter>
              <FinancialText>
                {'≈ ' + format(inBudgetCurrency, 'financial')}
              </FinancialText>
            </PrivacyFilter>
          </>
        )}
      </Text>
    </View>
  );
}

type BalanceStripProps = {
  balanceQuery: { name: `balance-query-${string}`; query: Query };
  account?: AccountEntity;
};

/** GuapWise: YNAB-style Cleared + Uncleared = Working balance. */
function BalanceStrip({ balanceQuery, account }: BalanceStripProps) {
  const { t } = useTranslation();
  const fx = useFx();
  // An account in another currency shows its own amounts, with the
  // working balance in the budget's currency underneath.
  const currencyCode = fx.currencyOf(account?.id)?.code;

  const working = useSheetValue<'balance', `balance-query-${string}`>({
    name: balanceQuery.name,
    query: balanceQuery.query,
  });
  const cleared = useSheetValue<'balance', `balance-query-${string}-cleared`>({
    name: (balanceQuery.name + '-cleared') as `balance-query-${string}-cleared`,
    query: balanceQuery.query.filter({ cleared: true }),
  });
  const uncleared = useSheetValue<
    'balance',
    `balance-query-${string}-uncleared`
  >({
    name: (balanceQuery.name +
      '-uncleared') as `balance-query-${string}-uncleared`,
    query: balanceQuery.query.filter({ cleared: false }),
  });

  // A total over several accounts counts them all in the budget's currency.
  const total = account ? null : balanceQuery.query;
  const workingAdjustment = useFxQueryAdjustment(total);
  const clearedAdjustment = useFxQueryAdjustment(
    total && total.filter({ cleared: true }),
  );

  const operator = (sign: string) => (
    <Text
      aria-hidden="true"
      style={{ fontSize: 18, fontWeight: 700, color: theme.pageTextSubdued }}
    >
      {sign}
    </Text>
  );

  return (
    <View
      data-testid="account-balance"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
    >
      <BalanceTile
        label={t('Cleared balance')}
        amount={cleared == null ? null : cleared + clearedAdjustment}
        currencyCode={currencyCode}
      />
      {operator('+')}
      <BalanceTile
        label={t('Uncleared balance')}
        amount={
          uncleared == null
            ? null
            : uncleared + workingAdjustment - clearedAdjustment
        }
        currencyCode={currencyCode}
      />
      {operator('=')}
      <BalanceTile
        label={t('Working balance')}
        amount={working == null ? null : working + workingAdjustment}
        isMain
        currencyCode={currencyCode}
        inBudgetCurrency={
          currencyCode && account && working != null
            ? fx.toBase(account.id, working)
            : undefined
        }
      />
    </View>
  );
}

type BalancesProps = {
  balanceQuery: { name: `balance-query-${string}`; query: Query };
  showExtraBalances: boolean;
  onToggleExtraBalances: () => void;
  account?: AccountEntity;
  isFiltered: boolean;
  filteredAmount?: number | null;
  filteredQuery?: Query;
};

export function Balances({
  balanceQuery,
  account,
  isFiltered,
  filteredAmount,
  filteredQuery,
}: BalancesProps) {
  const selectedItems = useSelectedItems();

  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        marginTop: -5,
        marginLeft: -14,
        gap: 10,
      }}
    >
      <BalanceStrip balanceQuery={balanceQuery} account={account} />
      {/* GuapWise: YNAB's Loan Planner for accounts that are owed. */}
      {account && <AccountTypeBar account={account} />}

      {selectedItems.size > 0 && (
        <SelectedBalance selectedItems={selectedItems} account={account} />
      )}
      {isFiltered && (
        <FilteredBalance
          filteredAmount={filteredAmount}
          filteredQuery={filteredQuery}
          account={account}
        />
      )}
    </View>
  );
}
