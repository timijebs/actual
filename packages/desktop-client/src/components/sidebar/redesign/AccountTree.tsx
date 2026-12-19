import { useState } from 'react';
import { Tree } from 'react-aria-components';
import type { Key } from 'react-aria-components';

import type { AccountEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { AccountCurrencyPopover } from '#components/guapwise/AccountCurrency';
import { AccountTypeMenu } from '#components/guapwise/LoanPlanner';

import { AccountGroupHeader } from './AccountGroupHeader';
import { AccountRow } from './AccountRow';
import { AccountTypeMenuContext } from './accountTypeMenu';
import { TreeItemEditingContext } from './treeItemEditing';
import { treeKeys } from './treeKeys';
import { useAccountTreeDragAndDrop } from './useAccountTreeDragAndDrop';
import type { AccountTreeSide } from './useAccountTreeDragAndDrop';
import type { GroupBucket } from './useSidebarAccountTree';

type AccountTreeProps = {
  label: string;
  side: AccountTreeSide;
  buckets: GroupBucket[];
  isDragDisabled: boolean;
  isBucketOpen?: (bucket: GroupBucket) => boolean;
  onToggleBucket?: (bucket: GroupBucket) => void;
};

export function AccountTree({
  label,
  side,
  buckets,
  isDragDisabled,
  isBucketOpen,
  onToggleBucket,
}: AccountTreeProps) {
  const { dragAndDropHooks, isGroupDropZoneActive, isDraggingGroup } =
    useAccountTreeDragAndDrop({ side, buckets, isDisabled: isDragDisabled });
  const [editingKey, setEditingKey] = useState<Key | null>(null);
  const [typeMenu, setTypeMenu] = useState<{
    account: AccountEntity;
    row: HTMLElement | null;
    kind: 'type' | 'currency';
  } | null>(null);

  const groupBuckets = buckets.filter(bucket => bucket.group != null);
  const expandedKeys = new Set<Key>(
    groupBuckets
      .filter(bucket => !isDraggingGroup && (isBucketOpen?.(bucket) ?? true))
      .map(bucket => treeKeys.group(bucket.group?.id ?? '')),
  );

  const onExpandedChange = (keys: Set<Key>) => {
    for (const bucket of groupBuckets) {
      const key = treeKeys.group(bucket.group?.id ?? '');
      if (keys.has(key) !== expandedKeys.has(key)) {
        onToggleBucket?.(bucket);
      }
    }
  };

  return (
    <TreeItemEditingContext.Provider value={{ editingKey, setEditingKey }}>
      <AccountTypeMenuContext.Provider
        value={(account, row, kind = 'type') =>
          setTypeMenu({ account, row, kind })
        }
      >
        <Tree
          aria-label={label}
          selectionMode="none"
          // In "arrow" mode, rows capture Left/Right to move focus between their
          // children, which pulls focus out of the rename input and ends editing.
          keyboardNavigationBehavior={editingKey == null ? 'arrow' : 'tab'}
          expandedKeys={expandedKeys}
          onExpandedChange={onExpandedChange}
          dragAndDropHooks={dragAndDropHooks}
          className={css({ outline: 'none' })}
        >
          {buckets.map(bucket =>
            bucket.group == null ? (
              bucket.accounts.map(account => (
                <AccountRow
                  key={treeKeys.account(account.id)}
                  account={account}
                  isClosed={side === 'closed'}
                />
              ))
            ) : (
              <AccountGroupHeader
                key={treeKeys.group(bucket.group.id)}
                group={bucket.group}
                side={side === 'off' ? 'off' : 'on'}
                accounts={bucket.accounts}
                failedCount={bucket.failedCount}
                isDropZoneActive={isGroupDropZoneActive(bucket.group.id)}
              />
            ),
          )}
        </Tree>
      </AccountTypeMenuContext.Provider>
      {typeMenu?.kind === 'currency' && (
        <AccountCurrencyPopover
          account={typeMenu.account}
          triggerRef={{ current: typeMenu.row }}
          isOpen
          onOpenChange={isOpen => {
            if (!isOpen) setTypeMenu(null);
          }}
          placement="right"
        />
      )}
      {typeMenu?.kind === 'type' && (
        <AccountTypeMenu
          account={typeMenu.account}
          triggerRef={{ current: typeMenu.row }}
          onClose={() => setTypeMenu(null)}
        />
      )}
    </TreeItemEditingContext.Provider>
  );
}
