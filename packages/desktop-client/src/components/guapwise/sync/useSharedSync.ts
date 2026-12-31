import { useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import type { SyncProblem } from '@actual-app/core/shared/guapwise-shared-sync';

import { setAppState } from '#app/appSlice';
import {
  closeBudget,
  loadAllFiles,
  loadBudget,
} from '#budgetfiles/budgetfilesSlice';
import { useRefreshServer } from '#components/ServerContext';
import { useMetadataPref } from '#hooks/useMetadataPref';
import { loadPrefs } from '#prefs/prefsSlice';
import { useDispatch } from '#redux';
import { getUserData } from '#users/usersSlice';

/** Everything that changes whether, and how, this device syncs. */
export function useSharedSync() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const refreshServer = useRefreshServer();
  const [budgetId] = useMetadataPref('id');

  /** Shows what the engine did: who is signed in, and to what. */
  async function refresh({ hasBudget }: { hasBudget: boolean }) {
    await refreshServer();
    await dispatch(getUserData());
    await dispatch(loadAllFiles());
    if (hasBudget) await dispatch(loadPrefs());
  }

  return {
    refresh: () => refresh({ hasBudget: Boolean(budgetId) }),

    /** Puts the open budget on all of the person's devices. */
    share: async (): Promise<SyncProblem | null> => {
      const { problem } = await send('guapwise/sync-share-budget');
      await refresh({ hasBudget: true });
      return problem ?? null;
    },

    /** Signs out; the budgets stay here, on their own from now on. */
    stop: async (): Promise<SyncProblem | null> => {
      const { problem } = await send('guapwise/sync-stop');
      if (problem) return problem;
      await refresh({ hasBudget: Boolean(budgetId) });
      return null;
    },

    /** Signs out and takes the shared budgets off this device. */
    removeFromDevice: async (): Promise<SyncProblem | null> => {
      await dispatch(closeBudget());
      dispatch(setAppState({ loadingText: t('Sending the last changes...') }));
      const { problem } = await send('guapwise/sync-remove-from-device');
      dispatch(setAppState({ loadingText: null }));
      if (problem) {
        // Back to where they were; nothing was removed
        if (budgetId) await dispatch(loadBudget({ id: budgetId }));
        return problem;
      }
      await refresh({ hasBudget: false });
      return null;
    },

    /** Deletes the account and its budgets on the server, not here. */
    deleteAccount: async (email: string): Promise<SyncProblem | null> => {
      const { problem } = await send('guapwise/sync-delete-account', {
        email,
      });
      if (problem) return problem;
      await refresh({ hasBudget: Boolean(budgetId) });
      return null;
    },
  };
}
