import { useTranslation } from 'react-i18next';

import type { SyncProblem } from '@actual-app/core/shared/guapwise-shared-sync';

/** What went wrong with signing in or syncing, and what to do about it. */
export function useSyncProblemText() {
  const { t } = useTranslation();
  return (problem: SyncProblem): string => {
    switch (problem) {
      case 'invalid-email':
        return t('That does not look like your email address. Check it.');
      case 'too-many-codes':
      case 'too-many-requests':
        return t('That was a lot of tries. Wait 15 minutes, then try again.');
      case 'mail-failed':
        return t('The email could not be sent. Try again in a few minutes.');
      case 'wrong-code':
        return t('That is not the code we sent. Check the newest email.');
      case 'code-expired':
        return t('That code no longer works. Ask for a new one.');
      case 'invite-needed':
        return t('That invitation code is not right. Check it.');
      case 'no-places':
        return t(
          'All places are taken for now. GuapWise still works on this device.',
        );
      case 'too-many-budgets':
        return t('You can keep 20 budgets here. Delete one first.');
      case 'storage-full':
        return t(
          'There is no room left for your budgets. Delete one you no longer use.',
        );
      case 'signed-out':
        return t('This device was signed out. Sign in again.');
      case 'offline':
        return t('No connection right now. Nothing was changed.');
      case 'forecast':
        return t('You are in a forecast. Go back to your real budget first.');
      default:
        return t('Something went wrong. Please try again.');
    }
  };
}
