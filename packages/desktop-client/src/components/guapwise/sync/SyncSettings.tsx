import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import type { SyncProblem } from '@actual-app/core/shared/guapwise-shared-sync';

import { DEMO_BUDGET_ID } from '#components/guapwise/demo';
import { gw } from '#components/guapwise/tokens';
import { useIsSharedServer } from '#components/ServerContext';
import { SettingsGroup } from '#components/settings/SettingsGroup';
import { SettingsRow } from '#components/settings/SettingsRow';
import { useMetadataPref } from '#hooks/useMetadataPref';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch, useSelector } from '#redux';

import { useSharedServer } from './sharedServer';
import type { SyncModalOptions } from './SyncModal';
import { useSyncProblemText } from './syncText';
import { useSharedSync } from './useSharedSync';

export function useOpenSync() {
  const dispatch = useDispatch();
  return (view: SyncModalOptions['view'] = 'sign-in') =>
    dispatch(
      pushModal({ modal: { name: 'guapwise-sync', options: { view } } }),
    );
}

/** Settings: one budget on all devices, through the shared server. */
export function SyncSettings() {
  const { t } = useTranslation();
  const problemText = useSyncProblemText();
  const server = useSharedServer();
  const isSignedIn = useIsSharedServer();
  const openSync = useOpenSync();
  const { share } = useSharedSync();
  const email = useSelector(state => state.user.data?.userName);
  const [budgetId] = useMetadataPref('id');
  const [cloudFileId] = useMetadataPref('cloudFileId');
  const [problem, setProblem] = useState<SyncProblem | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  if (!isSignedIn && !server) return null;

  if (!isSignedIn) {
    return (
      <SettingsGroup title={t('Laptop and phone')}>
        <SettingsRow
          title={t('The same budget on every device')}
          description={t(
            'Now this budget is only here. Sign in with your email to see it on your other devices too. Free while GuapWise is in beta.',
          )}
          control={
            <Button variant="primary" onPress={() => openSync()}>
              <Trans>Sign in</Trans>
            </Button>
          }
        />
      </SettingsGroup>
    );
  }

  return (
    <SettingsGroup title={t('Laptop and phone')}>
      <SettingsRow
        title={email || t('Signed in')}
        description={t(
          'Sign in with this email on another device to see the same budget there.',
        )}
        control={
          <Button onPress={() => openSync('sign-out')}>
            <Trans>Sign out</Trans>
          </Button>
        }
      />
      {!cloudFileId && budgetId !== DEMO_BUDGET_ID && (
        <SettingsRow
          title={t('This budget is only on this device')}
          control={
            <Button
              variant="primary"
              isDisabled={isBusy}
              onPress={() => {
                setIsBusy(true);
                void share().then(failure => {
                  setProblem(failure);
                  setIsBusy(false);
                });
              }}
            >
              <Trans>Put it on all my devices</Trans>
            </Button>
          }
        >
          {problem && (
            <Text role="alert" style={{ color: gw.red }}>
              {problemText(problem)}
            </Text>
          )}
        </SettingsRow>
      )}
      <SettingsRow
        title={t('Delete my account')}
        description={t('Removes your email and budgets from our server.')}
        control={
          <Button onPress={() => openSync('delete')}>
            <Trans>Delete</Trans>
          </Button>
        }
      />
    </SettingsGroup>
  );
}
