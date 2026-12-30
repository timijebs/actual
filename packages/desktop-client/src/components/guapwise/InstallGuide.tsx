import { useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { View } from '@actual-app/components/view';

import { SettingsGroup } from '#components/settings/SettingsGroup';

import type { InstallRoute } from './installDevice';
import { promptInstall } from './installPrompt';
import { gw } from './tokens';
import { useInstall } from './useInstall';

type Steps = { title: string; steps: string[]; note?: string };

function useSteps(): Record<InstallRoute, Steps> {
  const { t } = useTranslation();
  const iphoneSteps = [
    t(
      'Tap the Share button: the square with an arrow pointing up, at the bottom of Safari.',
    ),
    t('Scroll down and tap Add to Home Screen.'),
    t('Tap Add. GuapWise now sits on your home screen. Open it from there.'),
  ];
  const useSafari = t(
    'On an iPhone or iPad only Safari can add an app to the home screen. Open this same address in Safari, then follow the Safari steps.',
  );
  const androidSteps = [
    t('Tap the menu button (three dots) at the top right of Chrome.'),
    t('Tap Install app. If you only see Add to Home screen, tap that instead.'),
    t('Confirm. GuapWise now sits with your other apps.'),
  ];
  const laptopSteps = [
    t(
      'Look at the right end of the address bar for the install icon: a small screen with a down arrow.',
    ),
    t('Click it, then click Install.'),
    t(
      'GuapWise opens in its own window and gets a shortcut you can pin to your taskbar or dock. No install icon? Open the browser menu and look for Install GuapWise (Chrome) or Apps, then Install this site as an app (Edge).',
    ),
  ];

  return {
    'iphone-safari': {
      title: t('iPhone, in Safari'),
      steps: iphoneSteps,
    },
    'iphone-other': {
      title: t('iPhone, in another browser'),
      steps: [useSafari],
    },
    'ipad-safari': {
      title: t('iPad, in Safari'),
      steps: [
        t('Tap the Share button, at the top right of Safari.'),
        iphoneSteps[1],
        iphoneSteps[2],
      ],
    },
    'ipad-other': {
      title: t('iPad, in another browser'),
      steps: [useSafari],
    },
    'android-chrome': {
      title: t('Android, in Chrome'),
      steps: androidSteps,
    },
    'android-other': {
      title: t('Android, in another browser'),
      steps: [
        t(
          'Open this same address in Chrome, then follow the Chrome steps. Other Android browsers can add a shortcut, but Chrome makes it a proper app.',
        ),
      ],
    },
    'laptop-chrome': {
      title: t('Windows, Mac or Linux, in Chrome or Edge'),
      steps: laptopSteps,
    },
    'mac-safari': {
      title: t('Mac, in Safari'),
      steps: [
        t('In the menu bar choose File, then Add to Dock.'),
        t('Click Add. GuapWise now sits in your Dock.'),
      ],
      note: t(
        'This needs Safari 17 or newer. Older Safari can use Chrome or Edge instead.',
      ),
    },
    'laptop-firefox': {
      title: t('Firefox on a laptop'),
      steps: [
        t(
          'Firefox on a laptop cannot install web apps. Open this same address in Chrome or Edge to install it, or just bookmark it in Firefox.',
        ),
      ],
    },
    'laptop-other': {
      title: t('Another browser on a laptop'),
      steps: [
        t(
          'Open this same address in Chrome or Edge, then follow the Chrome and Edge steps. Any browser still works without installing; installing only gives you a shortcut and a window of its own.',
        ),
      ],
    },
  };
}

const ORDER: InstallRoute[] = [
  'iphone-safari',
  'android-chrome',
  'laptop-chrome',
  'mac-safari',
  'ipad-safari',
];

function StepList({ steps }: { steps: Steps }) {
  return (
    <View style={{ gap: 6 }}>
      <ol style={{ margin: 0, paddingLeft: 22, lineHeight: 1.6 }}>
        {steps.steps.map(step => (
          <li key={step} style={{ marginBottom: 4 }}>
            {step}
          </li>
        ))}
      </ol>
      {steps.note && <Text style={{ color: gw.muted }}>{steps.note}</Text>}
    </View>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <View
      style={{
        padding: 16,
        gap: 12,
        borderRadius: 10,
        border: `1px solid ${gw.line}`,
        background: gw.surface,
        color: gw.text,
        lineHeight: 1.5,
      }}
    >
      {children}
    </View>
  );
}

/** Settings page: how to put GuapWise on a phone or a laptop. */
export function InstallGuide() {
  const { t } = useTranslation();
  const { route, installed, canPrompt } = useInstall();
  const steps = useSteps();
  const [copied, setCopied] = useState(false);
  const [declined, setDeclined] = useState(false);
  const mine = steps[route];
  const others = ORDER.filter(r => r !== route);

  async function onInstall() {
    const accepted = await promptInstall();
    setDeclined(!accepted);
  }

  async function onCopy() {
    await navigator.clipboard?.writeText(window.location.origin);
    setCopied(true);
  }

  return (
    <>
      <SettingsGroup
        title={t('Put GuapWise on your device')}
        description={t(
          'Installing gives GuapWise its own icon and window, like any app, and opens it faster. There is no app store and nothing to download: it is this same page.',
        )}
      >
        <Card>
          {installed ? (
            <Text style={{ fontWeight: 600 }}>
              {t('GuapWise is installed on this device.')}
            </Text>
          ) : (
            <>
              <Text style={{ fontWeight: 600 }}>
                {t('On this device: {{device}}', { device: mine.title })}
              </Text>
              {canPrompt && (
                <View style={{ alignItems: 'flex-start', gap: 6 }}>
                  <Button variant="primary" onPress={onInstall}>
                    <Trans>Install on this device</Trans>
                  </Button>
                  {declined && (
                    <Text style={{ color: gw.muted }}>
                      {t(
                        'No problem. You can install it any time from this page.',
                      )}
                    </Text>
                  )}
                </View>
              )}
              <StepList steps={mine} />
              {(route === 'iphone-other' || route === 'ipad-other') && (
                <View style={{ alignItems: 'flex-start', gap: 6 }}>
                  <Button onPress={onCopy}>
                    <Trans>Copy this address</Trans>
                  </Button>
                  {copied && (
                    <Text style={{ color: gw.muted }}>
                      {t('Copied. Paste it into Safari.')}
                    </Text>
                  )}
                </View>
              )}
            </>
          )}
        </Card>
      </SettingsGroup>

      <SettingsGroup
        title={t('Other devices')}
        description={t(
          'Open this same address on each device you use, then follow the steps for that device.',
        )}
      >
        <View style={{ gap: 10 }}>
          {others.map(key => (
            <Card key={key}>
              <Text style={{ fontWeight: 600 }}>{steps[key].title}</Text>
              <StepList steps={steps[key]} />
            </Card>
          ))}
        </View>
      </SettingsGroup>

      <SettingsGroup title={t('What about my budget?')}>
        <Card>
          <Text>
            {t(
              'Installing does not copy your budget. If your budget lives on your own GuapWise server, open the same address on each device and sign in, and every device shows the same budget. If it lives only in this browser, it stays on this device. To move it, use Export under Settings, General, then Import on the other device. In Chrome or Edge, Settings, General can also save a daily copy to a folder, so keep one: it is your safety net. See the guide Keeping a copy of your budget.',
            )}
          </Text>
        </Card>
      </SettingsGroup>
    </>
  );
}
