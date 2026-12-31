// @ts-strict-ignore
import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Block } from '@actual-app/components/block';
import { ButtonWithLoading } from '@actual-app/components/button';
import { Paragraph } from '@actual-app/components/paragraph';
import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { importBudget } from '#budgetfiles/budgetfilesSlice';
import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { useNavigate } from '#hooks/useNavigate';
import { useDispatch } from '#redux';

export function ImportActualModal() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  function getErrorMessage(error: string): string {
    switch (error) {
      case 'not-zip-file':
        return t(
          'This is not a GuapWise backup. Choose the zip file you saved from GuapWise.',
        );
      case 'invalid-zip-file':
        return t(
          'This zip file does not hold a GuapWise backup. Choose the zip file you saved from GuapWise.',
        );
      case 'invalid-metadata-file':
        return t(
          'This backup is damaged and cannot be opened. Try an older one.',
        );
      case 'zip-too-large':
        return t(
          'This file is too large to import, sorry! Email hello@guapwise.eu for support.',
        );
      default:
        return t(
          'The import stopped halfway. Try again, or email hello@guapwise.eu if it keeps happening.',
        );
    }
  }

  async function onImport() {
    const res = await window.Actual.openFileDialog({
      properties: ['openFile'],
      filters: [{ name: 'actual', extensions: ['zip', 'blob'] }],
    });
    if (res) {
      setImporting(true);
      setError(null);
      try {
        const result = await dispatch(
          importBudget({ filepath: res[0], type: 'actual' }),
        ).unwrap();
        if (result.error) {
          setError(result.message ?? getErrorMessage(result.error));
        } else {
          void navigate('/budget');
        }
      } catch {
        setError(getErrorMessage('unknown'));
      } finally {
        setImporting(false);
      }
    }
  }

  return (
    <Modal name="import-actual" containerProps={{ style: { width: 400 } }}>
      {({ state }) => (
        <>
          <ModalHeader
            title={t('Open a GuapWise backup')}
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          <View style={{ ...styles.smallText, lineHeight: 1.5, marginTop: 20 }}>
            {error && (
              <Block style={{ color: theme.errorText, marginBottom: 15 }}>
                {error}
              </Block>
            )}

            <View style={{ '& > div': { lineHeight: '1.7em' } }}>
              <Paragraph>
                <Trans>
                  Choose a backup you saved from GuapWise (Settings, then Export
                  data) and it opens as a separate budget. It is one zip file:
                  leave it zipped. Backups exported from Actual Budget work too.
                </Trans>
              </Paragraph>

              <View style={{ alignSelf: 'center' }}>
                <ButtonWithLoading
                  variant="primary"
                  autoFocus
                  isLoading={importing}
                  onPress={onImport}
                >
                  <Trans>Select file...</Trans>
                </ButtonWithLoading>
              </View>
            </View>
          </View>
        </>
      )}
    </Modal>
  );
}
