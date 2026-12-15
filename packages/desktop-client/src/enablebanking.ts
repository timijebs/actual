import type { BankLinkInfo } from '@actual-app/core/shared/guapwise-bank-link';
import type { AccountEntity } from '@actual-app/core/types/models';

import { pushModal } from '#modals/modalsSlice';
import type { AppDispatch } from '#redux/store';

/** What a reconnect needs to know: which bank, and which accounts are on it. */
export type ReconnectBank = {
  bank: { name: string; country: string };
  /** The budget accounts that were linked through this bank. */
  accountIds: string[];
  /** What is remembered about every linked account's bank link. */
  links: Record<string, BankLinkInfo>;
};

export async function authorizeBank(
  dispatch: AppDispatch,
  upgradingAccountId?: AccountEntity['id'],
  reconnect?: ReconnectBank,
) {
  // GuapWise: one pop-up picks the bank, waits for the approval by itself
  // and links every account it covers.
  dispatch(
    pushModal({
      modal: {
        name: 'guapwise-bank-link',
        options: { upgradingAccountId, reconnect },
      },
    }),
  );
}
