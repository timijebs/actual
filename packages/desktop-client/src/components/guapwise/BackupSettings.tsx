import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';

import { SettingsRow } from '#components/settings/SettingsRow';
import { useMetadataPref } from '#hooks/useMetadataPref';

import { KEEP_COPIES } from './backupFolder';
import {
  canUseFolder,
  chooseFolder,
  saveCopy,
  stopBackups,
} from './backupRunner';
import {
  updateBackupState,
  useBackupLive,
  useBackupState,
} from './backupStore';
import { formatAgo } from './formatAgo';

/**
 * Settings, General, Data: the automatic backup folder. Chrome and Edge keep
 * a daily copy in a folder the user picks; other browsers get a weekly
 * reminder to save a copy by hand.
 */
export function BackupSettings() {
  const { t, i18n } = useTranslation();
  const [budgetId] = useMetadataPref('id');
  const [budgetName] = useMetadataPref('budgetName');
  const state = useBackupState();
  const live = useBackupLive();
  const [isBusy, setIsBusy] = useState(false);

  const budget = { id: budgetId ?? '', name: budgetName };
  const hasBudget = Boolean(budgetId);
  const last = hasBudget ? state.lastCopyAt[budget.id] : undefined;

  const lastText =
    last != null
      ? t('Last copy: {{when}}.', {
          when: formatAgo(last / 1000, i18n.language),
        })
      : '';

  async function run(action: () => Promise<unknown>) {
    setIsBusy(true);
    try {
      await action();
    } finally {
      setIsBusy(false);
    }
  }

  if (!canUseFolder()) {
    return (
      <View data-guide="backup-folder">
        <SettingsRow
          title={t('Backup folder')}
          description={
            <>
              <Trans>
                This browser cannot save to a folder by itself. Chrome and Edge
                can. Here, GuapWise reminds you about once a week to save a copy
                with Export.
              </Trans>
              {last != null && ` ${lastText}`}
            </>
          }
          control={
            <Button
              onPress={() =>
                updateBackupState(current => ({
                  ...current,
                  remindersOff: !current.remindersOff,
                  snoozedAt: undefined,
                }))
              }
            >
              {state.remindersOff ? (
                <Trans>Turn reminder on</Trans>
              ) : (
                <Trans>Turn reminder off</Trans>
              )}
            </Button>
          }
        />
      </View>
    );
  }

  if (!state.folderName) {
    return (
      <View data-guide="backup-folder">
        <SettingsRow
          title={t('Backup folder')}
          description={
            <Trans>
              Pick a folder and GuapWise saves a copy of this budget there about
              once a day, while it is open. Choose a new, empty folder, ideally
              one your cloud drive keeps safe. The copies are not protected by a
              password.
            </Trans>
          }
          control={
            <Button
              isDisabled={isBusy || !hasBudget}
              onPress={() => void run(() => chooseFolder(budget))}
            >
              <Trans>Choose folder</Trans>
            </Button>
          }
        />
      </View>
    );
  }

  return (
    <View data-guide="backup-folder">
      <SettingsRow
        title={t('Backup folder')}
        description={
          <>
            {t(
              'A copy of this budget is saved to the folder "{{folder}}" about once a day, while GuapWise is open. The last {{count}} copies stay. The copies are not protected by a password.',
              { folder: state.folderName, count: KEEP_COPIES },
            )}{' '}
            {last != null ? lastText : t('No copy yet.')}
          </>
        }
        control={
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button
              isDisabled={isBusy || live.isRunning || !hasBudget}
              onPress={() => void run(() => saveCopy(budget, { isTap: true }))}
            >
              <Trans>Back up now</Trans>
            </Button>
            <Button
              isDisabled={isBusy || !hasBudget}
              onPress={() => void run(() => chooseFolder(budget))}
            >
              <Trans>Change folder</Trans>
            </Button>
            <Button onPress={() => void run(stopBackups)}>
              <Trans>Stop</Trans>
            </Button>
          </View>
        }
      >
        {live.problem === 'folder-gone' && (
          <Text style={{ color: theme.errorText }}>
            <Trans>
              GuapWise cannot reach that folder. It may have been moved or
              deleted. Choose a folder again.
            </Trans>
          </Text>
        )}
        {live.problem === 'failed' && (
          <Text style={{ color: theme.errorText }}>
            <Trans>
              The last copy did not work. GuapWise will try again. If it keeps
              failing, check that the folder has room.
            </Trans>
          </Text>
        )}
        {live.needsPermission && (
          <Text style={{ color: theme.warningText }}>
            <Trans>
              Your browser wants a tap before GuapWise may write to the folder
              again. Press Back up now.
            </Trans>
          </Text>
        )}
      </SettingsRow>
    </View>
  );
}
