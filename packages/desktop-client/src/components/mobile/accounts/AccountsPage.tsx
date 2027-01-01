import { forwardRef, useCallback, useRef } from 'react';
import type { ComponentPropsWithoutRef } from 'react';
import type { DragItem } from 'react-aria';
import {
  Button as AriaButton,
  DropIndicator,
  ListBox,
  ListBoxItem,
  useDragAndDrop,
} from 'react-aria-components';
import { Trans, useTranslation } from 'react-i18next';
import { Navigate, useLocation } from 'react-router';

import { View } from '@actual-app/components/view';
import type { AccountEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { useMoveAccountMutation, useSyncAndDownloadMutation } from '#accounts';
import {
  accountTypeOf,
  familyOf,
  useAccountTypeLabels,
} from '#components/guapwise/accountTypes';
import type { AccountType } from '#components/guapwise/accountTypes';
import { BankLogo, useBankLogo } from '#components/guapwise/BankLogo';
import { useDayText } from '#components/guapwise/Holdings';
import {
  isOpenBudget,
  isOpenOther,
} from '#components/guapwise/phone/accountOrder';
import { PhoneIcon } from '#components/guapwise/phone/icons';
import type { PhoneIconName } from '#components/guapwise/phone/icons';
import {
  IconButton,
  Money,
  PAGE_SIDE,
  PhoneCard,
  pressable,
  RowText,
  RowTile,
  SectionLabel,
  WideButton,
} from '#components/guapwise/phone/ui';
import { gw } from '#components/guapwise/tokens';
import { useBankAccountStatus } from '#components/guapwise/useBankStatus';
import {
  formatIn,
  useFx,
  useFxAdjustment,
} from '#components/guapwise/useCurrency';
import { useHoldings } from '#components/guapwise/useHoldings';
import { MOBILE_NAV_SPACE } from '#components/mobile/MobileNavTabs';
import { PullToRefresh } from '#components/mobile/PullToRefresh';
import { MobilePageHeader, Page } from '#components/Page';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useAccounts } from '#hooks/useAccounts';
import { useFormat } from '#hooks/useFormat';
import { useLocalPref } from '#hooks/useLocalPref';
import { useNavigate } from '#hooks/useNavigate';
import { useSheetValue } from '#hooks/useSheetValue';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { replaceModal } from '#modals/modalsSlice';
import { useDispatch, useSelector } from '#redux';
import type { Binding, SheetFields } from '#spreadsheet';
import * as bindings from '#spreadsheet/bindings';

// Virtual account id for the all-accounts transaction list (/accounts/all)
export const ALL_ACCOUNTS_ID = 'all';

const isOpen = (account: AccountEntity) => !account.closed;
const isClosed = (account: AccountEntity) => !!account.closed;

/** A total of several accounts, all counted in the budget's currency. */
function useTotal<Field extends SheetFields<'account'>>(
  binding: Binding<'account', Field>,
  includes: (account: AccountEntity) => boolean,
): number {
  const adjustment = useFxAdjustment(includes);
  const value = useSheetValue<'account', Field>(binding);
  return Number(value ?? 0) + adjustment;
}

/** Everything together, and how it splits between the budget and the rest. */
function TotalCard({ hasBoth }: { hasBoth: boolean }) {
  const { t } = useTranslation();
  const format = useFormat();
  const navigate = useNavigate();
  const total = useTotal(bindings.allAccountBalance(), isOpen);
  const inside = useTotal(bindings.onBudgetAccountBalance(), isOpenBudget);
  const outside = useTotal(bindings.offBudgetAccountBalance(), isOpenOther);
  const share =
    inside > 0 && outside > 0 ? (inside / (inside + outside)) * 100 : null;

  const part = (path: string, label: string, amount: number, dot: string) => (
    <button
      type="button"
      onClick={() => navigate(path)}
      className={pressable}
      style={{ flex: 1, minWidth: 0, padding: '4px 0' }}
    >
      <span
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          fontSize: 13,
          color: gw.muted,
        }}
      >
        <span
          style={{ width: 8, height: 8, borderRadius: 3, background: dot }}
        />
        {label}
      </span>{' '}
      <Money size={16} colour={amount < 0 ? gw.red : gw.text}>
        {format(amount, 'financial')}
      </Money>
    </button>
  );

  return (
    <PhoneCard style={{ padding: 18, borderRadius: 24 }}>
      <button
        type="button"
        onClick={() => navigate(`/accounts/${ALL_ACCOUNTS_ID}`)}
        className={pressable}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <span style={{ flex: 1, minWidth: 0 }}>
          <span
            style={{
              display: 'block',
              fontSize: 14,
              fontWeight: 500,
              color: gw.muted,
            }}
          >
            <Trans>All accounts</Trans>
          </span>{' '}
          <Money
            size={36}
            weight={700}
            colour={total < 0 ? gw.red : gw.text}
            style={{ letterSpacing: '-0.02em', lineHeight: 1.2 }}
          >
            {format(total, 'financial')}
          </Money>
        </span>
        <span style={{ color: gw.muted }}>
          <PhoneIcon name="right" size={20} />
        </span>
      </button>
      {hasBoth && (
        <>
          {share != null && (
            <div
              aria-hidden="true"
              style={{
                display: 'flex',
                gap: 3,
                height: 8,
                margin: '14px 0 4px',
              }}
            >
              <span
                style={{
                  width: `${share}%`,
                  borderRadius: 4,
                  background: gw.gold,
                }}
              />
              <span
                style={{ flex: 1, borderRadius: 4, background: gw.lilac }}
              />
            </div>
          )}
          <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
            {part('/accounts/onbudget', t('In the budget'), inside, gw.gold)}
            {part('/accounts/offbudget', t('Outside'), outside, gw.lilac)}
          </div>
        </>
      )}
    </PhoneCard>
  );
}

const typeIcons: Partial<Record<AccountType, PhoneIconName>> = {
  checking: 'accounts',
  savings: 'lock',
  cash: 'cash',
  'credit-card': 'card',
  'line-of-credit': 'card',
  mortgage: 'home',
  'pay-later': 'clock',
  asset: 'insights',
};

type AccountListItemProps = ComponentPropsWithoutRef<
  typeof ListBoxItem<AccountEntity>
> & {
  isUpdated: boolean;
  onSelect: (account: AccountEntity) => void;
};

function AccountListItem({
  isUpdated,
  onSelect,
  ...props
}: AccountListItemProps) {
  const { value: account } = props;
  if (!account) {
    return null;
  }
  return (
    <ListBoxItem
      textValue={account.name}
      className={css({
        outline: 'none',
        '&:not(:last-child)': { borderBottom: `1px solid ${gw.surfaceRaised}` },
      })}
      {...props}
    >
      <AccountRow
        account={account}
        isUpdated={isUpdated}
        onPress={() => onSelect(account)}
      />
    </ListBoxItem>
  );
}

function AccountRow({
  account,
  isUpdated,
  onPress,
}: {
  account: AccountEntity;
  /** New payments just came in. */
  isUpdated: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const { types: labels } = useAccountTypeLabels();
  const fx = useFx();
  const currency = fx.currencyOf(account.id);
  const stored = useSheetValue<'account', 'balance'>(
    bindings.accountBalance(account.id),
  );
  const [savedType] = useSyncedPref(`guapwise-account-type-${account.id}`);
  const type = accountTypeOf(account, savedType, stored ?? 0);
  const { status } = useBankAccountStatus(account);
  const logo = useBankLogo(account);
  const isDebt = familyOf(type) === 'loan';
  const day = useDayText(useHoldings(account.id));
  const balance = stored == null ? null : fx.toBase(account.id, stored);

  const sync = {
    none: null,
    synced: null,
    syncing: { text: t('Syncing…'), colour: gw.lilac },
    soon: { text: t('Bank link ends soon'), colour: gw.gold },
    stopped: { text: t('Reconnect the bank'), colour: gw.red },
    error: { text: t("Couldn't sync"), colour: gw.red },
  }[status.kind];

  return (
    <AriaButton
      data-testid="account-list-item"
      onPress={onPress}
      className={pressable}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        width: '100%',
        minHeight: 68,
        padding: '10px 0',
      }}
    >
      {logo ? (
        <BankLogo account={account} size={42} radius={14} />
      ) : (
        <RowTile icon={typeIcons[type] ?? 'card'} />
      )}
      <RowText
        title={
          <>
            <span data-testid="account-name">{account.name}</span>
            {isUpdated && (
              <span
                aria-hidden="true"
                style={{
                  display: 'inline-block',
                  width: 8,
                  height: 8,
                  marginLeft: 8,
                  borderRadius: 999,
                  verticalAlign: 'middle',
                  background: gw.gold,
                }}
              />
            )}
          </>
        }
        note={
          sync ? (
            sync.text
          ) : day ? (
            <PrivacyFilter>{day.text}</PrivacyFilter>
          ) : (
            labels[type]
          )
        }
        noteColour={sync?.colour ?? day?.colour}
      />
      <span style={{ textAlign: 'right' }}>
        <Money
          data-testid="account-balance"
          colour={
            balance == null || balance === 0
              ? gw.muted
              : balance < 0 && !isDebt
                ? gw.red
                : gw.text
          }
        >
          {balance == null ? '…' : format(balance, 'financial')}
        </Money>
        {/* What an account in another currency really holds */}
        {currency && stored != null && (
          <span style={{ display: 'block', marginTop: 2 }}>
            <Money size={13} weight={400} colour={gw.muted}>
              {formatIn(stored, currency.code)}
            </Money>
          </span>
        )}
      </span>
    </AriaButton>
  );
}

function EmptyMessage({ onAddAccount }: { onAddAccount: () => void }) {
  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        padding: `30px 30px ${MOBILE_NAV_SPACE}`,
        color: gw.text,
        textAlign: 'center',
      }}
    >
      <RowTile icon="accounts" size={72} />
      <div style={{ fontSize: 21, fontWeight: 700 }}>
        <Trans>Add your first account</Trans>
      </div>
      <p
        style={{
          margin: 0,
          maxWidth: 320,
          fontSize: 15,
          lineHeight: 1.5,
          color: gw.muted,
        }}
      >
        <Trans>Start with the one you use every day.</Trans>
      </p>
      <WideButton
        isPrimary
        onClick={onAddAccount}
        style={{ flex: 'none', padding: '0 28px' }}
      >
        <Trans>Add account</Trans>
      </WideButton>
    </div>
  );
}

type AllAccountListProps = {
  accounts: AccountEntity[];
  onAddAccount: () => void;
  onOpenAccount: (account: AccountEntity) => void;
  onSync: () => Promise<void>;
};

function AllAccountList({
  accounts,
  onAddAccount,
  onOpenAccount,
  onSync,
}: AllAccountListProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const onBudgetAccounts = accounts.filter(isOpenBudget);
  const offBudgetAccounts = accounts.filter(isOpenOther);
  const closedAccounts = accounts.filter(isClosed);
  const closedTotal = useTotal(bindings.closedAccountBalance(), isClosed);

  const closedAccountsRef = useRef<HTMLDivElement | null>(null);
  const [showClosedAccounts, setShowClosedAccountsPref] = useLocalPref(
    'ui.showClosedAccounts',
  );

  const onToggleClosedAccounts = () => {
    const toggledState = !showClosedAccounts;
    setShowClosedAccountsPref(toggledState);
    if (toggledState) {
      // Scroll there once they are on the page, or nothing seems to happen
      setTimeout(() => {
        closedAccountsRef.current?.scrollIntoView({ behavior: 'smooth' });
      });
    }
  };

  return (
    <Page
      header={
        <MobilePageHeader
          title={t('Accounts')}
          rightContent={
            <IconButton
              icon="plus"
              label={t('Add account')}
              data-guide="add-account"
              onClick={onAddAccount}
            />
          }
        />
      }
      padding={0}
    >
      {accounts.length === 0 ? (
        <EmptyMessage onAddAccount={onAddAccount} />
      ) : (
        <PullToRefresh onRefresh={onSync}>
          <div
            aria-label={t('Account list')}
            role="group"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              minHeight: '100vh',
              boxSizing: 'border-box',
              padding: `4px ${PAGE_SIDE}px ${MOBILE_NAV_SPACE}`,
              color: gw.text,
              fontFamily: gw.font,
            }}
          >
            <TotalCard
              hasBoth={
                onBudgetAccounts.length > 0 && offBudgetAccounts.length > 0
              }
            />
            {onBudgetAccounts.length > 0 && (
              <>
                <SectionLabel style={{ marginTop: 8 }}>
                  <Trans>In the budget</Trans>
                </SectionLabel>
                <AccountList
                  aria-label={t('On budget accounts')}
                  accounts={onBudgetAccounts}
                  onOpenAccount={onOpenAccount}
                />
              </>
            )}
            {offBudgetAccounts.length > 0 && (
              <>
                <SectionLabel style={{ marginTop: 8 }}>
                  <Trans>Outside the budget</Trans>
                </SectionLabel>
                <AccountList
                  aria-label={t('Off budget accounts')}
                  accounts={offBudgetAccounts}
                  onOpenAccount={onOpenAccount}
                />
              </>
            )}
            {closedAccounts.length > 0 && (
              <>
                <button
                  type="button"
                  aria-expanded={!!showClosedAccounts}
                  onClick={onToggleClosedAccounts}
                  className={pressable}
                  style={{ minHeight: 44, marginTop: 4 }}
                >
                  <SectionLabel
                    end={
                      <Money size={14} weight={500} colour={gw.muted}>
                        {format(closedTotal, 'financial')}
                      </Money>
                    }
                  >
                    <span
                      style={{
                        flex: 1,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Trans>Closed accounts</Trans>
                      <PhoneIcon
                        name={showClosedAccounts ? 'up' : 'down'}
                        size={15}
                        weight={2.4}
                      />
                    </span>
                  </SectionLabel>
                </button>
                {showClosedAccounts && (
                  <AccountList
                    aria-label={t('Closed accounts')}
                    accounts={closedAccounts}
                    onOpenAccount={onOpenAccount}
                    ref={el => {
                      if (el) closedAccountsRef.current = el;
                    }}
                  />
                )}
              </>
            )}
          </div>
        </PullToRefresh>
      )}
    </Page>
  );
}

type AccountListProps = {
  'aria-label': string;
  accounts: AccountEntity[];
  onOpenAccount: (account: AccountEntity) => void;
};

const AccountList = forwardRef<HTMLDivElement, AccountListProps>(
  (
    { 'aria-label': ariaLabel, accounts, onOpenAccount }: AccountListProps,
    ref,
  ) => {
    const updatedAccounts = useSelector(state => state.account.updatedAccounts);

    const moveAccount = useMoveAccountMutation();

    const { dragAndDropHooks } = useDragAndDrop({
      getItems: keys =>
        [...keys].map(
          key =>
            ({
              'text/plain': key as AccountEntity['id'],
            }) as DragItem,
        ),
      renderDropIndicator: target => {
        return (
          <DropIndicator
            target={target}
            className={css({
              '&[data-drop-target]': {
                height: 4,
                backgroundColor: gw.gold,
                opacity: 1,
                borderRadius: 4,
              },
            })}
          />
        );
      },
      onReorder: e => {
        const [key] = e.keys;
        const accountIdToMove = key as AccountEntity['id'];
        const targetAccountId = e.target.key as AccountEntity['id'];

        if (e.target.dropPosition === 'before') {
          moveAccount.mutate({
            id: accountIdToMove,
            targetId: targetAccountId,
          });
        } else if (e.target.dropPosition === 'after') {
          const targetAccountIndex = accounts.findIndex(
            account => account.id === e.target.key,
          );
          if (targetAccountIndex === -1) {
            throw new Error(
              `Internal error: account with ID ${targetAccountId} not found.`,
            );
          }

          const nextToTargetAccount = accounts[targetAccountIndex + 1];

          moveAccount.mutate({
            id: accountIdToMove,
            // Due to the way `moveAccount` works, we use the account next to the
            // actual target account here because `moveAccount` always shoves the
            // account *before* the target account.
            // On the other hand, using `null` as `targetId`moves the account
            // to the end of the list.
            targetId: nextToTargetAccount?.id || null,
          });
        }
      },
    });
    return (
      <ListBox
        aria-label={ariaLabel}
        items={accounts}
        dependencies={[updatedAccounts]}
        dragAndDropHooks={dragAndDropHooks}
        ref={ref}
        style={{
          display: 'flex',
          flexDirection: 'column',
          flexShrink: 0,
          padding: '2px 14px',
          borderRadius: 22,
          background: gw.surface,
        }}
      >
        {account => (
          <AccountListItem
            key={account.id}
            id={account.id}
            value={account}
            isUpdated={updatedAccounts && updatedAccounts.includes(account.id)}
            onSelect={onOpenAccount}
          />
        )}
      </ListBox>
    );
  },
);

AccountList.displayName = 'AccountList';

export function AccountsPage() {
  const location = useLocation();
  const dispatch = useDispatch();
  const { data: accounts = [] } = useAccounts();
  const [_numberFormat] = useSyncedPref('numberFormat');
  const numberFormat = _numberFormat || 'comma-dot';
  const [hideFraction] = useSyncedPref('hideFraction');

  const navigate = useNavigate();

  const onOpenAccount = useCallback(
    (account: AccountEntity) => {
      void navigate(`/accounts/${account.id}`);
    },
    [navigate],
  );

  const onAddAccount = useCallback(() => {
    dispatch(replaceModal({ modal: { name: 'add-account', options: {} } }));
  }, [dispatch]);

  const syncAndDownload = useSyncAndDownloadMutation();
  const onSync = useCallback(async () => {
    syncAndDownload.mutate({});
  }, [syncAndDownload]);

  // Drill-downs (e.g. report activity) land on /accounts with filter
  // conditions in the location state; show them as filtered transactions.
  const filterConditions = location?.state?.filterConditions || [];
  if (filterConditions.length > 0) {
    return (
      <Navigate
        to={`/accounts/${ALL_ACCOUNTS_ID}`}
        state={location.state}
        replace
      />
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <AllAccountList
        // This key forces the whole table rerender when the number
        // format changes
        key={numberFormat + hideFraction}
        accounts={accounts}
        onAddAccount={onAddAccount}
        onOpenAccount={onOpenAccount}
        onSync={onSync}
      />
    </View>
  );
}
