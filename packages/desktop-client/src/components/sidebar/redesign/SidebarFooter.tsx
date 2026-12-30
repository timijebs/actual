import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import {
  SvgAdd,
  SvgBookReference,
  SvgCog,
} from '@actual-app/components/icons/v1';
import { theme } from '@actual-app/components/theme';
import { radius, spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';

import { replaceModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import { NavRow } from './NavRow';

export function SidebarFooter() {
  const { t } = useTranslation();
  const dispatch = useDispatch();

  return (
    <View
      style={{
        flexShrink: 0,
        borderTop: `1px solid ${theme.sidebarBorder}`,
        padding: spacing.sm,
      }}
    >
      <Button
        variant="bare"
        data-testid="sidebar-add-account"
        onPress={() =>
          dispatch(
            replaceModal({ modal: { name: 'add-account', options: {} } }),
          )
        }
        style={{
          justifyContent: 'flex-start',
          gap: spacing.sm,
          padding: spacing.sm,
          marginBottom: 4,
          borderRadius: radius.sm,
          fontSize: 14,
          fontWeight: 600,
          color: theme.sidebarItemText,
          backgroundColor: theme.sidebarItemBackgroundHover,
        }}
      >
        <SvgAdd width={13} height={13} style={{ flexShrink: 0 }} />
        <Trans>Add account</Trans>
      </Button>
      <NavRow title={t('Guides')} Icon={SvgBookReference} to="/guides" />
      <NavRow title={t('Settings')} Icon={SvgCog} to="/settings" />
    </View>
  );
}
