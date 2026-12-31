import React from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { Trans, useTranslation } from 'react-i18next';
import { NavLink, Route, Routes, useLocation } from 'react-router';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import {
  SvgAlertTriangle,
  SvgNavigationMenu,
} from '@actual-app/components/icons/v2';
import { SpaceBetween } from '@actual-app/components/space-between';
import type { CSSProperties } from '@actual-app/components/styles';
import { View } from '@actual-app/components/view';
import { isDevelopmentEnvironment } from '@actual-app/core/shared/environment';
import * as Platform from '@actual-app/core/shared/platform';

import { sync } from '#app/appSlice';
import { SharedArrayBufferWarning } from '#components/SharedArrayBufferWarning';
import { useGlobalPref } from '#hooks/useGlobalPref';
import { useIsTestEnv } from '#hooks/useIsTestEnv';
import { useNavigate } from '#hooks/useNavigate';
import { useSheetValue } from '#hooks/useSheetValue';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { useSyncStatus } from '#hooks/useSyncStatus';
import { useDispatch } from '#redux';
import * as bindings from '#spreadsheet/bindings';

import { AccountSyncCheck } from './accounts/AccountSyncCheck';
import { AnimatedRefresh } from './AnimatedRefresh';
import { setBarPopup } from './guapwise/barStore';
import { useShowGwSidebar } from './guapwise/GwSidebar';
import { IconTile, iconTileClass } from './guapwise/IconTile';
import { PhoneIcon } from './guapwise/phone/icons';
import { gw } from './guapwise/tokens';
import { HelpMenu } from './HelpMenu';
import { LoggedInUser } from './LoggedInUser';
import { useServerURL } from './ServerContext';
import { useSidebar } from './sidebar/SidebarProvider';
import { ThemeSelector } from './ThemeSelector';

function UncategorizedButton() {
  const count: number | null = useSheetValue(bindings.uncategorizedCount());
  if (count === null || count <= 0) {
    return null;
  }

  return (
    <NavLink
      to="/categories/uncategorized"
      className={iconTileClass}
      style={{ padding: '0 12px', color: gw.gold, textDecoration: 'none' }}
    >
      <PhoneIcon name="tag" size={16} />
      <Trans>{{ number: count }} without a category</Trans>
    </NavLink>
  );
}

type PrivacyButtonProps = {
  style?: CSSProperties;
};

function PrivacyButton({ style }: PrivacyButtonProps) {
  const { t } = useTranslation();
  const [isPrivacyEnabledPref, setPrivacyEnabledPref] =
    useSyncedPref('isPrivacyEnabled');
  const isPrivacyEnabled = String(isPrivacyEnabledPref) === 'true';

  useHotkeys(
    'shift+ctrl+p, shift+cmd+p, shift+meta+p',
    () => {
      setPrivacyEnabledPref(String(!isPrivacyEnabled));
    },
    {
      preventDefault: true,
      scopes: ['app'],
    },
    [setPrivacyEnabledPref, isPrivacyEnabled],
  );

  return (
    <IconTile
      icon={isPrivacyEnabled ? 'eyeOff' : 'eye'}
      guide="privacy"
      label={
        isPrivacyEnabled ? t('Disable privacy mode') : t('Enable privacy mode')
      }
      tip={isPrivacyEnabled ? t('Show amounts') : t('Hide amounts')}
      onClick={() => setPrivacyEnabledPref(String(!isPrivacyEnabled))}
      style={style}
    />
  );
}

/** Finds any screen, account, category or guide. Ctrl+K opens it too. */
function SearchButton() {
  const { t } = useTranslation();
  return (
    <IconTile
      icon="search"
      label={t('Search everything')}
      tip={t('Search everything (Ctrl+K)')}
      onClick={() => setBarPopup('search')}
    />
  );
}

function ServerSyncButton() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  // Give the layout some time to apply the starting animation so we
  // always finish it correctly even if the sync is almost instant
  const { isSyncing: syncing, syncState } = useSyncStatus({
    syncingEndDelayMs: 200,
  });
  const onSync = () => dispatch(sync());

  useHotkeys(
    'ctrl+s, cmd+s, meta+s',
    onSync,
    {
      enableOnFormTags: true,
      preventDefault: true,
      scopes: ['app'],
    },
    [onSync],
  );

  const isError = syncState === 'error';
  const isQuiet =
    syncState === 'disabled' ||
    syncState === 'offline' ||
    syncState === 'local';
  const tip = isError
    ? t('Sync error, click to retry')
    : syncState === 'offline'
      ? t('Offline, will sync when reconnected')
      : syncState === 'local'
        ? t('Local file, not connected to a server')
        : syncState === 'disabled'
          ? t('Syncing disabled for this file')
          : t(
              'Sync with your server to back up this file and access it on other devices',
            );

  return (
    <IconTile
      label={t('Server Sync')}
      tip={tip}
      onClick={onSync}
      disabled={syncState === 'offline'}
      style={{ color: isError ? gw.red : isQuiet ? gw.disabled : gw.text }}
    >
      {isError ? (
        <SvgAlertTriangle width={14} height={14} />
      ) : (
        <AnimatedRefresh width={15} height={15} animating={syncing} />
      )}
    </IconTile>
  );
}

/**
 * Opens the floating sidebar on screens too small for the one-bar sidebar.
 * Where that bar shows, its arrow does this job.
 */
export function SidebarMenuButton() {
  const { t } = useTranslation();
  const sidebar = useSidebar();
  const [floatingSidebar] = useGlobalPref('floatingSidebar');
  const showGwSidebar = useShowGwSidebar();
  if ((!floatingSidebar && !sidebar.alwaysFloats) || showGwSidebar) {
    return null;
  }
  return (
    <Button
      aria-label={t('Sidebar menu')}
      className="sidebar-menu-toggle"
      variant="bare"
      style={{ marginRight: 8 }}
      onHoverStart={e => {
        if (e.pointerType === 'mouse') {
          sidebar.setHidden(false);
        }
      }}
      onPress={e => {
        if (e.pointerType !== 'mouse') {
          sidebar.setHidden(!sidebar.hidden);
        }
      }}
    >
      <SvgNavigationMenu
        className="menu"
        style={{ width: 15, height: 15, left: 0 }}
      />
    </Button>
  );
}

/** Privacy, notifications, sync and help, at the right of the top row. */
export function TitlebarActions() {
  const serverURL = useServerURL();
  const isTestEnv = useIsTestEnv();
  return (
    <SpaceBetween gap={6}>
      <UncategorizedButton />
      <SearchButton />
      {isDevelopmentEnvironment() && !isTestEnv && <ThemeSelector />}
      <PrivacyButton />
      {serverURL ? <ServerSyncButton /> : null}
      <SharedArrayBufferWarning />
      <LoggedInUser isTile />
      <HelpMenu />
    </SpaceBetween>
  );
}

type TitlebarProps = {
  style?: CSSProperties;
};

export function Titlebar({ style }: TitlebarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { isNarrowWidth } = useResponsive();
  const [floatingSidebar] = useGlobalPref('floatingSidebar');
  const [budgetType = 'envelope'] = useSyncedPref('budgetType');
  // GuapWise's Plan screen puts these buttons in its own header row, so
  // the whole top of the screen is one line, as in YNAB.
  const isGuapwisePlan =
    location.pathname === '/budget' && budgetType !== 'tracking';

  return isNarrowWidth || isGuapwisePlan ? null : (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        // Level with the page's title, which leaves this side free
        padding: '14px 24px 0',
        pointerEvents: 'none',
        '& *': {
          pointerEvents: 'auto',
        },
        ...(!Platform.isBrowser && Platform.OS === 'mac' && floatingSidebar
          ? { paddingLeft: 80 }
          : {}),
        ...style,
      }}
    >
      <SidebarMenuButton />
      <View style={{ flex: 1 }} />
      {location.state?.goBack && (
        <button
          type="button"
          className={iconTileClass}
          style={{ padding: '0 14px 0 10px' }}
          onClick={() => navigate(-1)}
        >
          <PhoneIcon name="left" size={16} />
          <Trans>Back</Trans>
        </button>
      )}
      <Routes>
        <Route path="/accounts/:id" element={<AccountSyncCheck />} />
        <Route path="*" element={null} />
      </Routes>
      <TitlebarActions />
    </View>
  );
}
