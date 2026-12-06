import { useTranslation } from 'react-i18next';

import { Select } from '@actual-app/components/select';

import {
  isSidebarChoice,
  useSidebarChoice,
} from '#components/guapwise/useSidebarOnOpen';
import type { SidebarScreen } from '#components/guapwise/useSidebarOnOpen';

import { SettingsGroup } from './SettingsGroup';
import { SettingsRow } from './SettingsRow';

/** GuapWise: what the sidebar does when each screen opens. */
export function SidebarSettings() {
  const { t } = useTranslation();
  return (
    <SettingsGroup
      title={t('Sidebar')}
      description={t(
        'Choose whether the sidebar is pinned or tucked away when you open each screen. You can still pin or hide it any time.',
      )}
    >
      <SidebarRow screen="budget" title={t('Budget')} />
      <SidebarRow screen="accounts" title={t('Accounts')} />
      <SidebarRow screen="insights" title={t('Insights')} />
    </SettingsGroup>
  );
}

function SidebarRow({
  screen,
  title,
}: {
  screen: SidebarScreen;
  title: string;
}) {
  const { t } = useTranslation();
  const [choice, setChoice] = useSidebarChoice(screen);
  return (
    <SettingsRow
      title={title}
      control={
        <Select
          value={choice}
          onChange={value => {
            if (isSidebarChoice(value)) {
              setChoice(value);
            }
          }}
          options={[
            ['pinned', t('Pinned')],
            ['hidden', t('Hidden')],
            ['keep', t('Leave as it was')],
          ]}
        />
      }
    />
  );
}
