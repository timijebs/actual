import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import type {
  DevicesProblem,
  SignedInDevice,
} from '@actual-app/core/server/auth/guapwise-devices';

import { useIsSharedServer } from '#components/ServerContext';
import { SettingsRow } from '#components/settings/SettingsRow';

import { readDevice } from './deviceName';
import { formatAgo } from './formatAgo';
import { GwPopover } from './GwPopover';
import { EditorButton } from './TargetEditor';
import { gw } from './tokens';

/** Settings: every device signed in to the server, to sign the others out. */
export function SignedInDevices() {
  const { t } = useTranslation();
  const isShared = useIsSharedServer();
  const [devices, setDevices] = useState<SignedInDevice[] | null>(null);
  const [problem, setProblem] = useState<DevicesProblem | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    void send('guapwise/devices').then(answer => {
      if (!isCurrent) return;
      setProblem(answer.problem ?? null);
      if ('data' in answer) setDevices(answer.data);
    });
    return () => {
      isCurrent = false;
    };
  }, [reload]);

  const signOut = async (
    change: Promise<{ problem?: DevicesProblem | undefined }>,
  ) => {
    const { problem: failure } = await change;
    if (failure) setProblem(failure);
    else setReload(count => count + 1);
  };

  const hasOthers = devices?.some(device => !device.isCurrent);

  return (
    <SettingsRow
      title={t('Signed-in devices')}
      description={
        isShared
          ? t('Everything signed in as you. Sign out what you no longer use.')
          : t(
              'Everything signed in to your server. Sign out what you no longer use.',
            )
      }
      control={
        hasOthers && !problem ? (
          <SignOutButton
            label={t('Sign out all others')}
            title={t('Sign out all other devices?')}
            onConfirm={() => signOut(send('guapwise/devices-sign-out-others'))}
          />
        ) : undefined
      }
    >
      {problem ? (
        <View style={{ gap: spacing.sm, alignItems: 'flex-start' }}>
          <Text role="alert" style={{ ...styles.smallText, color: gw.muted }}>
            {problem === 'old-server'
              ? t(
                  'Your server has an older version of GuapWise. Update it, then come back here.',
                )
              : problem === 'offline'
                ? t("The server can't be reached right now.")
                : t('Something went wrong. Please try again.')}
          </Text>
          <Button onPress={() => setReload(count => count + 1)}>
            <Trans>Try again</Trans>
          </Button>
        </View>
      ) : (
        devices && (
          <View style={{ gap: spacing.sm }}>
            {devices.map(device => (
              <DeviceItem
                key={device.id}
                device={device}
                onSignOut={() =>
                  signOut(send('guapwise/devices-sign-out', { id: device.id }))
                }
              />
            ))}
          </View>
        )
      )}
    </SettingsRow>
  );
}

function useDeviceName() {
  const { t } = useTranslation();
  return ({ userAgent, lastSeenAt }: SignedInDevice) => {
    const { browser, system } = readDevice(userAgent);
    if (browser && system) {
      return t('{{browser}} on {{system}}', { browser, system });
    }
    return (
      system ??
      browser ??
      (lastSeenAt ? t('Another program') : t('Unknown device'))
    );
  };
}

function DeviceItem({
  device,
  onSignOut,
}: {
  device: SignedInDevice;
  onSignOut: () => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const name = useDeviceName()(device);
  const { isCurrent, lastSeenAt, signedInAt } = device;
  const language = i18n.resolvedLanguage || i18n.language;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: '10px 12px',
        minHeight: 56,
        borderRadius: 8,
        border: `1px solid ${gw.line}`,
        background: gw.surfaceRaised,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
          {name}
        </Text>
        <Text style={{ ...styles.smallText, color: gw.muted }}>
          {isCurrent
            ? t('This device')
            : lastSeenAt
              ? t('Last used {{when}}', {
                  when: formatAgo(lastSeenAt, language),
                })
              : t('Not used since your server was last updated')}
          {signedInAt && (
            <>
              {' · '}
              {t('signed in {{when}}', {
                when: formatAgo(signedInAt, language),
              })}
            </>
          )}
        </Text>
      </View>
      {!isCurrent && (
        <SignOutButton
          label={t('Sign out')}
          accessibleLabel={t('Sign out {{name}}', { name })}
          title={t('Sign out {{name}}?', { name })}
          onConfirm={onSignOut}
        />
      )}
    </View>
  );
}

function SignOutButton({
  label,
  accessibleLabel,
  title,
  onConfirm,
}: {
  label: ReactNode;
  accessibleLabel?: string;
  title: string;
  onConfirm: () => Promise<void>;
}) {
  const isShared = useIsSharedServer();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  return (
    <>
      <Button
        ref={triggerRef}
        aria-label={accessibleLabel}
        onPress={() => setIsOpen(true)}
      >
        {label}
      </Button>
      <GwPopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom end"
        width={300}
        style={{ padding: 16 }}
        aria-label={title}
      >
        <View style={{ gap: 12 }}>
          <Text style={{ fontSize: 15, fontWeight: 600 }}>{title}</Text>
          <Text style={{ fontSize: 13, lineHeight: 1.45, color: gw.muted }}>
            <Trans>
              It stops getting changes until someone signs in again. What is
              already on it stays.
            </Trans>{' '}
            {!isShared && (
              <Trans>Lost it? Change your server password too.</Trans>
            )}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <EditorButton onPress={() => setIsOpen(false)}>
              <Trans>Cancel</Trans>
            </EditorButton>
            <EditorButton
              isPrimary
              isDisabled={isBusy}
              onPress={() => {
                setIsBusy(true);
                void onConfirm().finally(() => {
                  setIsBusy(false);
                  setIsOpen(false);
                });
              }}
            >
              <Trans>Sign out</Trans>
            </EditorButton>
          </View>
        </View>
      </GwPopover>
    </>
  );
}
