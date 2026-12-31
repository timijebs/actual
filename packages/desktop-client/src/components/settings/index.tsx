import React, { useEffect } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Navigate, Outlet } from 'react-router';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { Input } from '@actual-app/components/input';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { listen } from '@actual-app/core/platform/client/connection';
import { isElectron } from '@actual-app/core/shared/environment';

import { closeBudget } from '#budgetfiles/budgetfilesSlice';
import { FormField, FormLabel } from '#components/forms';
import { BackupSettings } from '#components/guapwise/BackupSettings';
import { ConnectAi } from '#components/guapwise/ConnectAi';
import { InstallGuide } from '#components/guapwise/InstallGuide';
import { SignedInDevices } from '#components/guapwise/SignedInDevices';
import { MOBILE_NAV_SPACE } from '#components/mobile/MobileNavTabs';
import { MobilePageHeader, Page } from '#components/Page';
import { useServerURL, useServerVersion } from '#components/ServerContext';
import { useAppLockStatus } from '#hooks/useAppLockStatus';
import { useFeatureFlag } from '#hooks/useFeatureFlag';
import { useMetadataPref } from '#hooks/useMetadataPref';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { loadPrefs, saveSyncedPrefs } from '#prefs/prefsSlice';
import { useDispatch } from '#redux';

import { ApiKeys } from './ApiKeys';
import { AppLockSettings } from './AppLockSettings';
import { AuthSettings } from './AuthSettings';
import { Backups } from './Backups';
import { CurrencySettings } from './Currency';
import { ExperimentalFeatures } from './Experimental';
import { ExportBudget } from './Export';
import { FormatSettings } from './Format';
import { GuideSettings } from './GuideSettings';
import { RepairTransactions } from './RepairTransactions';
import { ResetCache, ResetSync } from './Reset';
import { SettingsBackButton } from './SettingsBackButton';
import { SettingsGroup } from './SettingsGroup';
import { SettingsNav } from './SettingsNav';
import { SettingsPageTitle } from './SettingsPageTitle';
import { SettingsRow } from './SettingsRow';
import { SidebarSettings } from './SidebarSettings';

/**
 * GuapWise keeps About short: its version, and the open-source app it is
 * built on, whose MIT licence asks for that credit.
 */
function About() {
  const { t } = useTranslation();
  const serverURL = useServerURL();
  const version = useServerVersion();

  return (
    <SettingsGroup
      title={t('About')}
      description={
        <Trans>
          GuapWise is built on Actual Budget, an open-source app shared under
          the MIT licence.
        </Trans>
      }
    >
      <SettingsRow
        title={t('App version')}
        control={
          <Text data-vrt-mask style={styles.tnum}>
            {`v${window.Actual?.ACTUAL_VERSION}`}
          </Text>
        }
      />
      {serverURL && (
        <SettingsRow
          title={t('Server version')}
          control={
            <Text data-vrt-mask style={styles.tnum}>
              {version}
            </Text>
          }
        />
      )}
    </SettingsGroup>
  );
}

function AdvancedAbout() {
  const [budgetId] = useMetadataPref('id');
  const [groupId] = useMetadataPref('groupId');
  const { t } = useTranslation();
  const idStyle = { userSelect: 'text', wordBreak: 'break-all' } as const;

  return (
    <SettingsGroup
      title={t('Budget file')}
      description={t(
        'IDs are the names GuapWise uses to identify your budget internally.',
      )}
    >
      <SettingsRow
        title={t('Budget ID')}
        description={t('Identifies the budget file.')}
        control={<Text style={idStyle}>{budgetId}</Text>}
      />
      {groupId && (
        <SettingsRow
          title={t('Sync ID')}
          description={t('Used to access the budget on the server.')}
          control={<Text style={idStyle}>{groupId}</Text>}
        />
      )}
    </SettingsGroup>
  );
}

type SettingsSectionsProps = {
  title: string;
  children: ReactNode;
};

function SettingsSections({ title, children }: SettingsSectionsProps) {
  const { isNarrowWidth } = useResponsive();

  const sections = (
    <View
      data-testid="settings"
      style={{
        marginTop: isNarrowWidth ? 10 : 0,
        flexShrink: 0,
        maxWidth: 640,
        width: '100%',
        gap: spacing.xl,
        paddingBottom: MOBILE_NAV_SPACE,
      }}
    >
      {children}
    </View>
  );

  if (!isNarrowWidth) {
    return (
      <View style={{ flexShrink: 0, gap: spacing.lg }}>
        <SettingsPageTitle>{title}</SettingsPageTitle>
        {sections}
      </View>
    );
  }

  return (
    <Page
      header={
        <MobilePageHeader title={title} leftContent={<SettingsBackButton />} />
      }
    >
      {sections}
    </Page>
  );
}

export function SettingsIndex() {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const [budgetName] = useMetadataPref('budgetName');
  const dispatch = useDispatch();

  if (!isNarrowWidth) {
    return <Navigate to="/settings/general" replace />;
  }

  return (
    <Page
      header={
        <MobilePageHeader
          title={t('Settings')}
          leftContent={<SettingsBackButton />}
        />
      }
      padding={16}
    >
      <View
        data-testid="settings"
        style={{
          marginTop: 4,
          flexShrink: 0,
          gap: 30,
          paddingBottom: MOBILE_NAV_SPACE,
        }}
      >
        <View
          style={{
            gap: 10,
            flexDirection: 'row',
            alignItems: 'flex-end',
            width: '100%',
          }}
        >
          {/* The only spot to close a budget on mobile */}
          <FormField style={{ flex: 1 }}>
            <FormLabel title={t('Budget name')} />
            <Input
              value={budgetName}
              disabled
              style={{ color: theme.buttonNormalDisabledText }}
            />
          </FormField>
          <Button
            onPress={() => void dispatch(closeBudget())}
            style={{ flexShrink: 0 }}
          >
            <Trans>Switch file</Trans>
          </Button>
        </View>
        <SettingsNav />
      </View>
    </Page>
  );
}

export function GeneralSettings() {
  const { t } = useTranslation();
  const [fileId] = useMetadataPref('cloudFileId');
  const isCurrencyExperimentalEnabled = useFeatureFlag('currency');
  const serverURL = useServerURL();
  const [appLockStatus, setAppLockStatus] = useAppLockStatus();
  const { isNarrowWidth } = useResponsive();

  return (
    <SettingsSections title={t('General')}>
      {/* GuapWise is for people coming from YNAB, so Settings only keeps
          what YNAB has: no themes (GuapWise is dark), no sidebar editor,
          no budget type (always envelopes), no language picker. */}
      <FormatSettings />
      {!isNarrowWidth && <SidebarSettings />}
      <GuideSettings />
      {isCurrencyExperimentalEnabled && <CurrencySettings />}
      {(serverURL || appLockStatus) && (
        <SettingsGroup title={t('Security')}>
          {appLockStatus && (
            <AppLockSettings
              status={appLockStatus}
              onStatusChange={setAppLockStatus}
            />
          )}
          {serverURL && <SignedInDevices />}
          <AuthSettings />
          {serverURL && fileId && (
            <ApiKeys key={`${serverURL}:${fileId}`} fileId={fileId} />
          )}
        </SettingsGroup>
      )}
      <About />
      <SettingsGroup title={t('Data')}>
        {isElectron() && <Backups />}
        <ExportBudget />
        {!isElectron() && <BackupSettings />}
      </SettingsGroup>
    </SettingsSections>
  );
}

export function AiSettings() {
  const { t } = useTranslation();

  return (
    <SettingsSections title={t('Connect your AI')}>
      <View data-guide="connect-ai" style={{ gap: spacing.xl }}>
        <ConnectAi />
      </View>
    </SettingsSections>
  );
}

export function InstallSettings() {
  const { t } = useTranslation();

  return (
    <SettingsSections title={t('Install GuapWise')}>
      <InstallGuide />
    </SettingsSections>
  );
}

export function AdvancedSettings() {
  const { t } = useTranslation();

  return (
    <SettingsSections title={t('Advanced')}>
      <AdvancedAbout />
      <SettingsGroup title={t('Troubleshooting')}>
        <ResetCache />
        <ResetSync />
        <RepairTransactions />
      </SettingsGroup>
    </SettingsSections>
  );
}

export function ExperimentalSettings() {
  const { t } = useTranslation();

  return (
    <SettingsSections title={t('Experimental')}>
      <ExperimentalFeatures />
    </SettingsSections>
  );
}

export function Settings() {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const dispatch = useDispatch();
  const isCurrencyExperimentalEnabled = useFeatureFlag('currency');
  const [defaultCurrencyCode] = useSyncedPref('defaultCurrencyCode');
  const hasDefaultCurrencyCode =
    defaultCurrencyCode != null && defaultCurrencyCode !== '';

  useEffect(() => {
    const unlisten = listen('prefs-updated', () => {
      void dispatch(loadPrefs());
    });

    void dispatch(loadPrefs());
    return () => unlisten();
  }, [dispatch]);

  useEffect(() => {
    if (!isCurrencyExperimentalEnabled && hasDefaultCurrencyCode) {
      void dispatch(saveSyncedPrefs({ prefs: { defaultCurrencyCode: '' } }));
    }
  }, [dispatch, isCurrencyExperimentalEnabled, hasDefaultCurrencyCode]);

  if (isNarrowWidth) {
    return <Outlet />;
  }

  return (
    <Page header={t('Settings')}>
      <View
        style={{
          flexDirection: 'row',
          flex: 1,
          gap: spacing.xl,
          paddingTop: 10,
        }}
      >
        <SettingsNav />
        <View style={{ flex: 1, overflowY: 'auto' }}>
          <Outlet />
        </View>
      </View>
    </Page>
  );
}
