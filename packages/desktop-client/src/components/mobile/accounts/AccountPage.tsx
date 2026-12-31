import React, { Fragment, useCallback } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router';

import { send } from '@actual-app/core/platform/client/connection';
import type { AccountEntity } from '@actual-app/core/types/models';

import { useReopenAccountMutation, useUpdateAccountMutation } from '#accounts';
import {
  SwipingTitle,
  useAccountSwipe,
} from '#components/guapwise/phone/AccountSwipe';
import { PhoneIcon } from '#components/guapwise/phone/icons';
import { pressable } from '#components/guapwise/phone/ui';
import { gw } from '#components/guapwise/tokens';
import { useBankAccountStatus } from '#components/guapwise/useBankStatus';
import { MobileBackButton } from '#components/mobile/MobileBackButton';
import { BANK_FILES } from '#components/modals/ImportTransactionsModal/utils';
import { MobilePageHeader, Page } from '#components/Page';
import { useAccount } from '#hooks/useAccount';
import { useSyncedPref } from '#hooks/useSyncedPref';
import {
  collapseModals,
  openAccountCloseModal,
  pushModal,
  replaceModal,
} from '#modals/modalsSlice';
import { addNotification } from '#notifications/notificationsSlice';
import { useDispatch } from '#redux';

import { AccountTransactions } from './AccountTransactions';
import { AllAccountTransactions } from './AllAccountTransactions';
import { OffBudgetAccountTransactions } from './OffBudgetAccountTransactions';
import { OnBudgetAccountTransactions } from './OnBudgetAccountTransactions';

export function AccountPage() {
  const { t } = useTranslation();
  const [_numberFormat] = useSyncedPref('numberFormat');
  const numberFormat = _numberFormat || 'comma-dot';
  const [hideFraction] = useSyncedPref('hideFraction');

  const { id: accountIdParam } = useParams();

  const account = useAccount(accountIdParam || '');

  const { swipe, ...swiping } = useAccountSwipe(accountIdParam);

  const nameFromId = useCallback(
    (id: string | undefined) => {
      switch (id) {
        case 'onbudget':
          return t('In the budget');
        case 'offbudget':
          return t('Outside the budget');
        case 'uncategorized':
          return t('Uncategorized');
        case 'closed':
          return t('Closed accounts');
        default:
          return t('All accounts');
      }
    },
    [t],
  );

  return (
    <Page
      header={
        <MobilePageHeader
          title={
            <SwipingTitle accountId={accountIdParam} {...swiping}>
              {account ? (
                <AccountHeader account={account} />
              ) : accountIdParam === 'all' ? (
                <AllAccountsHeader />
              ) : (
                <TitleText>{nameFromId(accountIdParam)}</TitleText>
              )}
            </SwipingTitle>
          }
          swipe={swipe}
          leftContent={<MobileBackButton />}
        />
      }
      padding={0}
    >
      {/* This key forces the whole table rerender when the number format
          changes, and starts afresh (search, scroll) in another account */}
      <Fragment key={`${accountIdParam}${numberFormat}${hideFraction}`}>
        {account ? (
          <AccountTransactions account={account} />
        ) : accountIdParam === 'onbudget' ? (
          <OnBudgetAccountTransactions />
        ) : accountIdParam === 'offbudget' ? (
          <OffBudgetAccountTransactions />
        ) : (
          <AllAccountTransactions />
        )}
      </Fragment>
    </Page>
  );
}

function AccountHeader({ account }: { readonly account: AccountEntity }) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const { mutate: updateAccount } = useUpdateAccountMutation();

  const onSave = useCallback(
    (account: AccountEntity) => {
      updateAccount({ account });
    },
    [updateAccount],
  );

  const onSaveNotes = useCallback(async (id: string, notes: string) => {
    await send('notes-save', { id, note: notes });
  }, []);

  const onEditNotes = useCallback(
    (id: string) => {
      dispatch(
        pushModal({
          modal: {
            name: 'notes',
            options: {
              id: `account-${id}`,
              name: account.name,
              onSave: onSaveNotes,
            },
          },
        }),
      );
    },
    [account.name, dispatch, onSaveNotes],
  );

  const onCloseAccount = useCallback(() => {
    void dispatch(openAccountCloseModal({ accountId: account.id }));
  }, [account.id, dispatch]);

  const { mutate: reopenAccount } = useReopenAccountMutation();

  const onReopenAccount = useCallback(() => {
    reopenAccount({ id: account.id });
  }, [account.id, reopenAccount]);

  const [, setSearchParams] = useSearchParams();

  const onReconcile = useCallback(() => {
    dispatch(
      pushModal({
        modal: {
          name: 'account-reconcile',
          options: {
            accountId: account.id,
            onReconcile: (amount: number) => {
              setSearchParams(
                prev => {
                  prev.set('reconcile', String(amount));
                  return prev;
                },
                { replace: true },
              );
              dispatch(
                collapseModals({
                  rootModalName: 'account-menu',
                }),
              );
            },
          },
        },
      }),
    );
  }, [account.id, dispatch, setSearchParams]);

  const onImport = useCallback(async () => {
    // First thing after the tap: a phone only opens its files then
    const files = await window.Actual.openFileDialog({
      filters: [
        {
          name: t('Financial files'),
          extensions: BANK_FILES,
        },
      ],
    });
    if (!files?.[0]) {
      return;
    }
    dispatch(
      replaceModal({
        modal: {
          name: 'import-transactions',
          options: {
            accountId: account.id,
            filename: files[0],
            onImported: didChange => {
              dispatch(
                addNotification({
                  notification: {
                    type: 'message',
                    message: didChange
                      ? t('The payments from your file are in.')
                      : t('You already had everything in that file.'),
                  },
                }),
              );
            },
          },
        },
      }),
    );
  }, [account.id, dispatch, t]);

  const onClick = useCallback(() => {
    dispatch(
      pushModal({
        modal: {
          name: 'account-menu',
          options: {
            accountId: account.id,
            onSave,
            onEditNotes,
            onCloseAccount,
            onReopenAccount,
            onReconcile,
            onImport,
          },
        },
      }),
    );
  }, [
    account.id,
    dispatch,
    onCloseAccount,
    onEditNotes,
    onImport,
    onReconcile,
    onReopenAccount,
    onSave,
  ]);

  const { status } = useBankAccountStatus(account);
  const dot = {
    none: null,
    synced: gw.green,
    syncing: gw.lilac,
    soon: gw.gold,
    stopped: gw.red,
    error: gw.red,
  }[status.kind];

  return (
    <TitleButton guide="phone-account-name" onPress={onClick}>
      {dot && (
        <span
          aria-hidden="true"
          style={{
            width: 8,
            height: 8,
            flexShrink: 0,
            borderRadius: 999,
            background: dot,
          }}
        />
      )}
      <TitleText>
        {account.closed
          ? t('Closed: {{accountName}}', { accountName: account.name })
          : account.name}
      </TitleText>
    </TitleButton>
  );
}

/** A title that opens a menu, with the arrow that says so. */
function TitleButton({
  guide,
  onPress,
  children,
}: {
  guide?: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-guide={guide}
      onClick={onPress}
      className={pressable}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        minWidth: 0,
        maxWidth: '100%',
      }}
    >
      {children}
      <span style={{ color: gw.muted }}>
        <PhoneIcon name="down" size={16} weight={2.4} />
      </span>
    </button>
  );
}

function TitleText({ children }: { children: ReactNode }) {
  return (
    <span
      style={{
        minWidth: 0,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </span>
  );
}

function AllAccountsHeader() {
  const dispatch = useDispatch();

  const onClick = useCallback(() => {
    dispatch(
      pushModal({
        modal: {
          name: 'all-accounts-menu',
          options: {},
        },
      }),
    );
  }, [dispatch]);

  return (
    <TitleButton onPress={onClick}>
      <TitleText>
        <Trans>All accounts</Trans>
      </TitleText>
    </TitleButton>
  );
}
