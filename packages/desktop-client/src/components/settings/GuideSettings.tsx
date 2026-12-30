import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';

import { useFirstMonth } from '#components/guapwise/guides/useFirstMonth';
import { useNavigate } from '#hooks/useNavigate';

import { SettingsGroup } from './SettingsGroup';
import { SettingsRow } from './SettingsRow';

/** GuapWise: the guided first month can come back, and where guides live. */
export function GuideSettings() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { state, update, restart } = useFirstMonth();
  const isShown = state !== null && !state.isHidden && !state.isFinished;

  return (
    <SettingsGroup title={t('Guides')}>
      <SettingsRow
        title={t('Guided first month')}
        description={t(
          'One small step at a time, in a card at the top of Budget.',
        )}
        control={
          <Button
            onPress={() => {
              if (isShown) {
                update({ isHidden: true });
              } else if (state && !state.isFinished) {
                update({ isHidden: false });
              } else {
                restart();
              }
            }}
          >
            {isShown ? <Trans>Hide</Trans> : <Trans>Show on Budget</Trans>}
          </Button>
        }
      />
      <SettingsRow
        title={t('All guides')}
        description={t(
          'Short explanations of everything, a word list, and answers for when you are stuck.',
        )}
        control={
          <Button onPress={() => void navigate('/guides')}>
            <Trans>Open</Trans>
          </Button>
        }
      />
    </SettingsGroup>
  );
}
