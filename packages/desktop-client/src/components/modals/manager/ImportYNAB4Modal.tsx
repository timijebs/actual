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
import { ImportProgress } from '#components/modals/manager/ImportProgress';
import { useNavigate } from '#hooks/useNavigate';
import { useDispatch } from '#redux';

export function ImportYNAB4Modal() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  function getErrorMessage(error: string): string {
    switch (error) {
      case 'not-ynab4':
        return t(
          'This is not a budget from the old desktop app. Choose the zip file you made of its data folder.',
        );
      default:
        return t(
          'The import stopped halfway and nothing was kept. Try again, or email hello@guapwise.eu if it keeps happening.',
        );
    }
  }

  async function onImport() {
    const res = await window.Actual.openFileDialog({
      properties: ['openFile'],
      filters: [{ name: 'budget', extensions: ['zip'] }],
    });
    if (res) {
      setImporting(true);
      setError(null);
      try {
        const result = await dispatch(
          importBudget({ filepath: res[0], type: 'ynab4' }),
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
    <Modal
      name="import-ynab4"
      isDismissable={!importing}
      containerProps={{ style: { width: 400 } }}
    >
      {({ state }) => (
        <>
          <ModalHeader
            title={t('Import from the old desktop app')}
            rightContent={
              !importing && <ModalCloseButton onPress={() => state.close()} />
            }
          />
          <View style={{ ...styles.smallText, lineHeight: 1.5, marginTop: 20 }}>
            {error && (
              <Block style={{ color: theme.errorText, marginBottom: 15 }}>
                {error}
              </Block>
            )}

            <View style={{ alignItems: 'center' }}>
              <Paragraph>
                <Trans>
                  Look in your Documents folder for the old app's folder. Your
                  budget is in there, with a name that ends in{' '}
                  <code>.ynab4</code>.
                </Trans>
              </Paragraph>
              <Paragraph>
                <Trans>
                  <strong>Make it a zip file:</strong> right-click it and choose
                  Compress (Mac) or Send to, Compressed (zipped) folder
                  (Windows). Then select it here.
                </Trans>
              </Paragraph>
              {!importing && (
                <View>
                  <ButtonWithLoading
                    variant="primary"
                    autoFocus
                    onPress={onImport}
                  >
                    <Trans>Select zip file...</Trans>
                  </ButtonWithLoading>
                </View>
              )}
              <ImportProgress />
            </View>
          </View>
        </>
      )}
    </Modal>
  );
}
