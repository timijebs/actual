import { useContext, useState } from 'react';
import { TreeItem, TreeItemContent } from 'react-aria-components';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

import { InitialFocus } from '@actual-app/components/initial-focus';
import { Input } from '@actual-app/components/input';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { radius, spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import type { AccountEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { useReopenAccountMutation, useUpdateAccountMutation } from '#accounts';
import { BankLogo } from '#components/guapwise/BankLogo';
import { DayPercent } from '#components/guapwise/Holdings';
import {
  useBankAccountStatus,
  useBankText,
} from '#components/guapwise/useBankStatus';
import { useDayChange, useHoldings } from '#components/guapwise/useHoldings';
import { useContextMenu } from '#hooks/useContextMenu';
import { useUpdatedAccounts } from '#hooks/useUpdatedAccounts';
import { openAccountCloseModal, pushModal } from '#modals/modalsSlice';
import { useDispatch, useSelector } from '#redux';
import * as bindings from '#spreadsheet/bindings';
import { isTouchDevice } from '#util/isTouchDevice';

import { AccountHoverCard } from './AccountHoverCard';
import { AccountTypeMenuContext } from './accountTypeMenu';
import { DragHandle } from './DragHandle';
import { SidebarBalance } from './SidebarBalance';
import { focusRingStyle } from './styles';
import { SyncDot, useSyncDotLabel } from './SyncDot';
import type { SyncDotStatus } from './SyncDot';
import { useTreeItemEditing } from './treeItemEditing';
import { treeKeys } from './treeKeys';

type AccountRowProps = {
  account: AccountEntity;
  isClosed?: boolean;
};

export function AccountRow({ account, isClosed }: AccountRowProps) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const location = useLocation();
  const updatedAccounts = useUpdatedAccounts();
  const isUpdated = !isClosed && updatedAccounts.includes(account.id);
  const [isEditing, setIsEditing] = useTreeItemEditing(
    treeKeys.account(account.id),
  );
  const href = `/accounts/${account.id}`;
  const isActive = location.pathname === href;

  const reopenAccount = useReopenAccountMutation();
  const updateAccount = useUpdateAccountMutation();

  const isContextMenuOpen = useSelector(state =>
    state.contextMenu.items.some(
      i =>
        typeof i === 'object' && 'name' in i && i.name.startsWith('account-'),
    ),
  );
  const [rowElement, setRowElement] = useState<HTMLDivElement | null>(null);
  const openTypeMenu = useContext(AccountTypeMenuContext);
  useContextMenu({
    triggerRef: { current: rowElement },
    enabled: !isTouchDevice(),
    items: [
      {
        name: 'account-rename',
        text: t('Rename'),
        onClick: () => setIsEditing(true),
      },
      isClosed
        ? {
            name: 'account-reopen',
            text: t('Reopen'),
            onClick: () => reopenAccount.mutate({ id: account.id }),
          }
        : {
            name: 'account-close',
            text: t('Close'),
            onClick: () =>
              dispatch(openAccountCloseModal({ accountId: account.id })),
          },
      {
        name: 'account-type',
        text: t('Change account type'),
        hidden: isClosed || !openTypeMenu,
        onClick: () => openTypeMenu?.(account, rowElement),
      },
      {
        name: 'account-currency',
        text: t('Currency'),
        hidden: isClosed || !openTypeMenu,
        onClick: () => openTypeMenu?.(account, rowElement, 'currency'),
      },
      {
        name: 'account-group',
        text: t('Set account group'),
        onClick: () =>
          dispatch(
            pushModal({
              modal: {
                name: 'account-groups',
                options: { accountId: account.id },
              },
            }),
          ),
      },
    ],
  });

  const bankText = useBankText();
  const { status: bankStatus, link: bankLink } = useBankAccountStatus(account);
  let status: SyncDotStatus | null = null;
  if (!isClosed) {
    if (bankStatus.kind === 'syncing') {
      status = 'pending';
    } else if (bankStatus.kind === 'soon') {
      status = 'soon';
    } else if (bankStatus.kind === 'stopped' || bankStatus.kind === 'error') {
      status = 'error';
    } else if (bankStatus.kind === 'synced') {
      status = 'synced';
    }
  }
  const statusTitle =
    status == null || status === 'pending'
      ? undefined
      : bankText.tooltip(account, bankStatus, bankLink);
  const day = useDayChange(useHoldings(account.id));
  const dotLabel = useSyncDotLabel(status);
  const statusLabel = statusTitle ?? dotLabel;

  return (
    <TreeItem
      ref={setRowElement}
      id={treeKeys.account(account.id)}
      textValue={account.name}
      href={isEditing ? undefined : href}
      onAuxClick={e => {
        if (e.button === 1 && !isEditing) {
          window.open(href, '_blank');
        }
      }}
      className={css({
        outline: 'none',
        borderRadius: radius.sm,
        cursor: 'pointer',
        color: isClosed ? theme.sidebarTextMuted : theme.sidebarItemText,
        ...(isUpdated && {
          fontWeight: 700,
          color: theme.sidebarItemTextUpdated,
        }),
        ...(isActive && {
          backgroundColor: theme.sidebarItemBackgroundSelected,
          color: theme.sidebarItemTextSelected,
          fontWeight: 'normal',
        }),
        '&[data-hovered], &[data-focus-visible]': {
          backgroundColor: isActive
            ? theme.sidebarItemBackgroundSelected
            : theme.sidebarItemBackgroundHover,
        },
        '&[data-focus-visible]': focusRingStyle,
        '&[data-dragging]': { opacity: 0.5 },
      })}
    >
      <TreeItemContent>
        {({ level, isHovered, isFocusVisible }) => (
          <AccountHoverCard
            account={account}
            isDisabled={isContextMenuOpen || isEditing}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.xs,
                // GuapWise: roomier rows, like YNAB's sidebar.
                paddingBlock: 9,
                paddingRight: spacing.sm,
                paddingLeft: spacing.sm + spacing.sm * level,
                fontSize: 14,
              }}
            >
              {!isClosed && <BankLogo account={account} size={18} />}
              {isEditing ? (
                <InitialFocus>
                  <Input
                    aria-label={t('Account name')}
                    style={{ flex: 1, padding: 0, fontSize: 13 }}
                    defaultValue={account.name}
                    onKeyDown={e => e.stopPropagation()}
                    onEnter={newAccountName => {
                      if (newAccountName.trim() !== '') {
                        updateAccount.mutate({
                          account: { id: account.id, name: newAccountName },
                        });
                      }
                      setIsEditing(false);
                    }}
                    onEscape={() => setIsEditing(false)}
                    onBlur={() => setIsEditing(false)}
                  />
                </InitialFocus>
              ) : (
                <Text style={{ flex: 1, ...styles.ellipsisText }}>
                  {account.name}
                </Text>
              )}
              {statusLabel != null && (
                <Text style={styles.visuallyHidden}>{statusLabel}</Text>
              )}
              {!isClosed && !isEditing && day && (
                <DayPercent percent={day.percent} size={11.5} />
              )}
              <SidebarBalance
                binding={bindings.accountBalance(account.id)}
                accountId={account.id}
                style={{
                  fontSize: 13,
                  color:
                    isClosed ||
                    isUpdated ||
                    isActive ||
                    isHovered ||
                    isFocusVisible
                      ? 'inherit'
                      : theme.sidebarItemTextSubdued,
                  marginLeft: spacing.xs,
                }}
              />
              <View
                style={{
                  width: 16,
                  flexShrink: 0,
                  alignItems: 'center',
                }}
              >
                {status != null && (
                  <SyncDot status={status} title={statusTitle} />
                )}
              </View>
              <DragHandle />
            </View>
          </AccountHoverCard>
        )}
      </TreeItemContent>
    </TreeItem>
  );
}
