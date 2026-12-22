import { createContext } from 'react';

import type { AccountEntity } from '@actual-app/core/types/models';

/**
 * GuapWise: opens the "Change account type" (or "Currency") pop-up for a
 * sidebar row. The
 * pop-up lives beside the tree, since a tree row can only hold its own
 * content.
 */
export const AccountTypeMenuContext = createContext<
  | ((
      account: AccountEntity,
      row: HTMLElement | null,
      kind?: 'type' | 'currency',
    ) => void)
  | null
>(null);
