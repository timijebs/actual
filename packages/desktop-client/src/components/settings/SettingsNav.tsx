import { Trans, useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';

import {
  LineChat,
  LineDownload,
  LineSettings,
  LineSliders,
} from '#components/guapwise/lineIcons';
import { pageTitleStyle } from '#components/Page';
import {
  getDefaultSidebarMenuItems,
  getSidebarMenuItemPath,
  isSettingsSection,
  isSettingsSectionOnMobile,
} from '#components/sidebar/sidebarMenu';
import { useSidebarMenuItemDetails } from '#components/sidebar/useSidebarMenuItemDetails';
import { useSidebarMenu } from '#hooks/useSidebarMenu';

import { SettingsNavLink } from './SettingsNavLink';

export function SettingsNav() {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const { settingsItems, isItemAvailable } = useSidebarMenu();
  const itemDetails = useSidebarMenuItemDetails();

  // GuapWise: YNAB has flags, not tags, so Tags stays out of Settings.
  const menuItems = (
    isNarrowWidth
      ? getDefaultSidebarMenuItems().filter(
          item =>
            isSettingsSection(item.id) &&
            isSettingsSectionOnMobile(item.id) &&
            isItemAvailable(item.id),
        )
      : settingsItems
  ).filter(item => item.id !== 'tags');

  return (
    <View
      role="navigation"
      aria-label={t('Settings')}
      style={
        isNarrowWidth
          ? {
              flexShrink: 0,
              backgroundColor: theme.settingsCardBackground,
              borderRadius: 22,
            }
          : { width: 190, flexShrink: 0, gap: spacing.xxs }
      }
    >
      {!isNarrowWidth && (
        <Text
          style={{
            ...pageTitleStyle,
            lineHeight: '36px',
            marginBottom: spacing.sm,
          }}
        >
          <Trans>Settings</Trans>
        </Text>
      )}
      <SettingsNavLink
        title={t('General')}
        Icon={LineSettings}
        to="/settings/general"
      />
      {menuItems.map(item => (
        <SettingsNavLink
          key={item.id}
          title={itemDetails[item.id].title}
          Icon={itemDetails[item.id].Icon}
          to={getSidebarMenuItemPath(item.id, false)}
        />
      ))}
      <SettingsNavLink
        title={t('Connect your AI')}
        Icon={LineChat}
        to="/settings/ai"
      />
      <SettingsNavLink
        title={t('Install GuapWise')}
        Icon={LineDownload}
        to="/settings/install"
      />
      <SettingsNavLink
        title={t('Advanced')}
        Icon={LineSliders}
        to="/settings/advanced"
      />
    </View>
  );
}
