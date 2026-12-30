import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { ButtonWithLoading } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { send } from '@actual-app/core/platform/client/connection';
import { format } from 'date-fns';

import { noteManualCopy } from '#components/guapwise/backupRunner';
import { useMetadataPref } from '#hooks/useMetadataPref';

import { SettingsRow } from './SettingsRow';

export function ExportBudget() {
  const { t } = useTranslation();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [budgetName] = useMetadataPref('budgetName');
  const [budgetId] = useMetadataPref('id');
  const [encryptKeyId] = useMetadataPref('encryptKeyId');

  async function onExport() {
    setIsLoading(true);
    setError(null);
    setWarnings([]);

    const response = await send('export-budget');

    if ('error' in response && response.error) {
      setError(response.error);
      setIsLoading(false);
      console.log('Export error code:', response.error);
      return;
    }

    if (response.data) {
      setWarnings(response.warnings ?? []);
      try {
        await window.Actual.saveFile(
          response.data,
          `${format(new Date(), 'yyyy-MM-dd')}-${budgetName}.zip`,
          t('Export budget'),
        );
        // A copy saved by hand counts as the last copy this device knows of
        if (budgetId) noteManualCopy(budgetId);
      } catch {
        setError('export-error');
      }
    }
    setIsLoading(false);
  }

  return (
    <SettingsRow
      title={t('Export')}
      description={
        <>
          <Trans>
            Save your whole budget as a zip file, as a backup or to move it to
            another device. To bring it back, close the open budget, click
            "Import file", then choose "GuapWise backup".
          </Trans>
          {encryptKeyId ? (
            <>
              {' '}
              <Trans>
                Even though encryption is enabled, the exported zip file will
                not have any encryption.
              </Trans>
            </>
          ) : null}
        </>
      }
      control={
        <ButtonWithLoading onPress={onExport} isLoading={isLoading}>
          <Trans>Export data</Trans>
        </ButtonWithLoading>
      }
    >
      {error && (
        <Text style={{ color: theme.errorText }}>
          <Trans>
            An unknown error occurred while exporting. Please report this as a
            new issue on GitHub.
          </Trans>
        </Text>
      )}
      {warnings.includes('exceeds-import-size-limit') && (
        <Text style={{ color: theme.warningText }}>
          <Trans>
            This export is larger than GuapWise can safely re-import. You may
            not be able to restore this backup.
          </Trans>
        </Text>
      )}
      {warnings.includes('may-exceed-available-memory') && (
        <Text style={{ color: theme.warningText }}>
          <Trans>
            This export is larger than the memory available on this device.
            Restoring it here may fail.
          </Trans>
        </Text>
      )}
    </SettingsRow>
  );
}
