import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { ButtonWithLoading } from '@actual-app/components/button';
import { send } from '@actual-app/core/platform/client/connection';

import { resetSync } from '#app/appSlice';
import { useMetadataPref } from '#hooks/useMetadataPref';
import { useDispatch } from '#redux';

import { SettingsRow } from './SettingsRow';

export function ResetCache() {
  const { t } = useTranslation();
  const [resetting, setResetting] = useState(false);

  async function onResetCache() {
    setResetting(true);
    await send('reset-budget-cache');
    setResetting(false);
  }

  return (
    <SettingsRow
      title={t('Budget cache')}
      description={
        <Trans>
          Works out every number again, if one looks wrong. Safe to do.
        </Trans>
      }
      control={
        <ButtonWithLoading isLoading={resetting} onPress={onResetCache}>
          <Trans>Reset budget cache</Trans>
        </ButtonWithLoading>
      }
    />
  );
}

export function ResetSync() {
  const { t } = useTranslation();
  const [groupId] = useMetadataPref('groupId');
  const dispatch = useDispatch();

  const [resetting, setResetting] = useState(false);

  async function onResetSync() {
    setResetting(true);
    await dispatch(resetSync());
    setResetting(false);
  }

  if (!groupId) {
    return null;
  }

  return (
    <SettingsRow
      title={t('Sync')}
      description={
        <Trans>
          A fresh start for syncing, if it is stuck. Your other devices then
          have to download this budget again.
        </Trans>
      }
      control={
        <ButtonWithLoading isLoading={resetting} onPress={onResetSync}>
          <Trans>Reset sync</Trans>
        </ButtonWithLoading>
      }
    />
  );
}
