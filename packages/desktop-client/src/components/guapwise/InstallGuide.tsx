import { useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { css } from '@emotion/css';

import { useServerURL } from '#components/ServerContext';

import { GuapwiseLogo } from './GuapwiseLogo';
import { GuideLink } from './guides/GuideText';
import type { Device, InstallRoute } from './installDevice';
import { promptInstall } from './installPrompt';
import { PhoneIcon } from './phone/icons';
import type { PhoneIconName } from './phone/icons';
import { useSharedServer } from './sync/sharedServer';
import { useOpenSync } from './sync/SyncSettings';
import { gw } from './tokens';
import { useInstall } from './useInstall';

/** One thing to press, with a picture of it. */
type Step = { icon: PhoneIconName; text: ReactNode; hint?: ReactNode };

const addToHomeScreen: Step = {
  icon: 'addBox',
  text: (
    <Trans>
      Tap <strong>Add to Home Screen</strong>
    </Trans>
  ),
};

const add: Step = {
  icon: 'check',
  text: (
    <Trans>
      Tap <strong>Add</strong>
    </Trans>
  ),
};

/** Safari shows this switch since version 26. */
const addAsApp: Step = {
  ...add,
  hint: <Trans>Leave Open as Web App on.</Trans>,
};

const notInTheList = (
  <Trans>
    Not there? Tap <strong>View More</strong> first.
  </Trans>
);

/** Safari on an iPhone once its menu is open, since version 26. */
const fromShare: Step[] = [
  {
    icon: 'share',
    text: (
      <Trans>
        Tap <strong>Share</strong>
      </Trans>
    ),
  },
  {
    icon: 'down',
    text: (
      <Trans>
        Tap <strong>View More</strong>
      </Trans>
    ),
    hint: <Trans>The last button of the bottom row.</Trans>,
  },
  addToHomeScreen,
  addAsApp,
];

/**
 * What to press, for each device and browser. Checked on 1 January 2027:
 * iPhone on Ibk's own (Safari 27), the others in the help pages of Google,
 * Microsoft, Mozilla and Apple.
 */
const STEPS: Record<InstallRoute, Step[]> = {
  'iphone-safari': [
    {
      icon: 'pageMenu',
      text: (
        <Trans>
          Tap the <strong>lines</strong>, to the left of the address
        </Trans>
      ),
      hint: <Trans>You see three dots instead? Tap those.</Trans>,
    },
    ...fromShare,
  ],
  'iphone-safari-26': [
    {
      icon: 'more',
      text: (
        <Trans>
          Tap the <strong>three dots</strong> beside the address
        </Trans>
      ),
      hint: (
        <Trans>
          No dots? Tap the lines to the left of the address instead.
        </Trans>
      ),
    },
    ...fromShare,
  ],
  'iphone-safari-old': [
    {
      icon: 'share',
      text: (
        <Trans>
          Tap <strong>Share</strong>, at the bottom of Safari
        </Trans>
      ),
    },
    { ...addToHomeScreen, hint: <Trans>Scroll down to find it.</Trans> },
    add,
  ],
  'iphone-chrome': [
    {
      icon: 'share',
      text: (
        <Trans>
          Tap <strong>Share</strong>, to the right of the address
        </Trans>
      ),
    },
    { ...addToHomeScreen, hint: notInTheList },
    add,
  ],
  'ipad-safari': [
    {
      icon: 'share',
      text: (
        <Trans>
          Tap <strong>Share</strong>, at the top right
        </Trans>
      ),
    },
    { ...addToHomeScreen, hint: notInTheList },
    add,
  ],
  'use-safari': [
    {
      icon: 'compass',
      text: (
        <Trans>
          Open this address in <strong>Safari</strong>
        </Trans>
      ),
      hint: <Trans>This page then shows what to tap.</Trans>,
    },
  ],
  'android-chrome': [
    {
      icon: 'dots',
      text: (
        <Trans>
          Tap the <strong>three dots</strong>, to the right of the address
        </Trans>
      ),
    },
    {
      icon: 'download',
      text: (
        <Trans>
          Tap <strong>Install and create shortcut</strong>
        </Trans>
      ),
      hint: <Trans>Some phones say Add to Home screen.</Trans>,
    },
    {
      icon: 'check',
      text: (
        <Trans>
          Tap <strong>Install</strong>
        </Trans>
      ),
    },
  ],
  'android-firefox': [
    {
      icon: 'dots',
      text: (
        <Trans>
          Tap the <strong>three dots</strong>
        </Trans>
      ),
    },
    {
      icon: 'download',
      text: (
        <Trans>
          Tap <strong>Install</strong>
        </Trans>
      ),
    },
    {
      icon: 'check',
      text: (
        <Trans>
          Tap <strong>Add automatically</strong>
        </Trans>
      ),
    },
  ],
  'use-chrome': [
    {
      icon: 'compass',
      text: (
        <Trans>
          Open this address in <strong>Chrome</strong>
        </Trans>
      ),
      hint: <Trans>This page then shows what to tap.</Trans>,
    },
  ],
  'laptop-chrome': [
    {
      icon: 'dots',
      text: (
        <Trans>
          Click the <strong>three dots</strong>, at the top right of Chrome
        </Trans>
      ),
    },
    {
      icon: 'share',
      text: (
        <Trans>
          Choose <strong>Cast, save, and share</strong>
        </Trans>
      ),
    },
    {
      icon: 'download',
      text: (
        <Trans>
          Choose <strong>Install page as app</strong>
        </Trans>
      ),
      hint: <Trans>It may also say Install GuapWise.</Trans>,
    },
  ],
  'laptop-edge': [
    {
      icon: 'more',
      text: (
        <Trans>
          Click the <strong>three dots</strong>, at the top right of Edge
        </Trans>
      ),
    },
    {
      icon: 'right',
      text: (
        <Trans>
          Choose <strong>More tools</strong>, then <strong>Apps</strong>
        </Trans>
      ),
    },
    {
      icon: 'download',
      text: (
        <Trans>
          Choose <strong>Install this site as an app</strong>
        </Trans>
      ),
    },
  ],
  'mac-safari': [
    {
      icon: 'menuBar',
      text: (
        <Trans>
          In the menu bar, click <strong>File</strong>
        </Trans>
      ),
    },
    {
      icon: 'addBox',
      text: (
        <Trans>
          Choose <strong>Add to Dock</strong>
        </Trans>
      ),
    },
    {
      icon: 'check',
      text: (
        <Trans>
          Click <strong>Add</strong>
        </Trans>
      ),
    },
  ],
  'windows-firefox': [
    {
      icon: 'download',
      text: (
        <Trans>
          Click the <strong>web apps button</strong> in the address bar
        </Trans>
      ),
      hint: <Trans>Not there? Update Firefox, or use Chrome or Edge.</Trans>,
    },
    {
      icon: 'check',
      text: (
        <Trans>
          Click <strong>Yes</strong> to keep it on your taskbar
        </Trans>
      ),
    },
  ],
  'use-chrome-or-edge': [
    {
      icon: 'compass',
      text: (
        <Trans>
          Open this address in <strong>Chrome</strong> or <strong>Edge</strong>
        </Trans>
      ),
      hint: <Trans>This browser can't install GuapWise.</Trans>,
    },
  ],
};

const cardClass = css({
  display: 'flex',
  flexDirection: 'column',
  gap: 18,
  padding: 20,
  borderRadius: 22,
  background: gw.surface,
  color: gw.text,
  fontFamily: gw.font,
  fontSize: 15,
  lineHeight: 1.45,
});

function StepRow({ number, step }: { number: number; step: Step }) {
  return (
    <li style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
      <span
        aria-hidden="true"
        style={{
          width: 12,
          flexShrink: 0,
          color: gw.muted,
          fontWeight: 600,
          textAlign: 'center',
        }}
      >
        {number}
      </span>
      <span
        style={{
          display: 'grid',
          placeItems: 'center',
          width: 44,
          height: 44,
          flexShrink: 0,
          borderRadius: 14,
          background: gw.tile,
          color: gw.gold,
        }}
      >
        <PhoneIcon name={step.icon} size={22} />
      </span>
      <span style={{ minWidth: 0 }}>
        {step.text}
        {step.hint && (
          <span style={{ display: 'block', color: gw.muted, fontSize: 13.5 }}>
            {step.hint}
          </span>
        )}
      </span>
    </li>
  );
}

function useTitle(device: Device) {
  const { t } = useTranslation();
  switch (device) {
    case 'iphone':
      return t('Put GuapWise on your iPhone');
    case 'ipad':
      return t('Put GuapWise on your iPad');
    case 'android':
      return t('Put GuapWise on your phone');
    default:
      return t('Put GuapWise on your computer');
  }
}

/**
 * Settings page: how to put GuapWise on the device it is open on. Only that
 * device: any other one shows its own steps when this page is opened there.
 */
export function InstallGuide() {
  const { t } = useTranslation();
  const { device, route, installed, canPrompt } = useInstall();
  const title = useTitle(device);
  const serverURL = useServerURL();
  const sharedServer = useSharedServer();
  const openSync = useOpenSync();
  const address = sharedServer?.url ?? window.location.origin;
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    await navigator.clipboard?.writeText(address);
    setCopied(true);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section className={cardClass}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <GuapwiseLogo size={52} />
          <div style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
              {installed ? t('GuapWise is on this device') : title}
            </h2>
            <div style={{ color: gw.muted, fontSize: 14 }}>
              {installed
                ? t('Open it from its icon.')
                : t('Opens like an app. Nothing to download.')}
            </div>
          </div>
        </div>
        {/* One button when the browser can do it, or else what to press */}
        {!installed &&
          (canPrompt ? (
            <Button
              variant="primary"
              onPress={() => void promptInstall()}
              style={{ minHeight: 48, borderRadius: 16, fontSize: 15 }}
            >
              <Trans>Install</Trans>
            </Button>
          ) : (
            <ol
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                margin: 0,
                padding: 0,
                listStyle: 'none',
              }}
            >
              {STEPS[route].map((step, index) => (
                <StepRow key={index} number={index + 1} step={step} />
              ))}
            </ol>
          ))}
      </section>

      <section className={cardClass} style={{ gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
            <Trans>On another device too?</Trans>
          </h2>
          <div style={{ color: gw.muted, fontSize: 14 }}>
            {sharedServer && !serverURL ? (
              <Trans>
                Sign in here once, then there. You get the same budget.
              </Trans>
            ) : serverURL ? (
              <Trans>
                Open this address there and sign in. You get the same budget.
              </Trans>
            ) : (
              <Trans>
                Open this address there. Each device keeps its own budget,{' '}
                <GuideLink to="own-server">unless you have a server</GuideLink>.
              </Trans>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {sharedServer && !serverURL && (
            <Button
              variant="primary"
              onPress={() => openSync()}
              style={{ minHeight: 40, borderRadius: 12 }}
            >
              <Trans>Sign in</Trans>
            </Button>
          )}
          <Button onPress={onCopy} style={{ minHeight: 40, borderRadius: 12 }}>
            {copied ? <Trans>Copied</Trans> : <Trans>Copy the address</Trans>}
          </Button>
          <span
            style={{
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              color: gw.muted,
              fontSize: 13.5,
            }}
          >
            {new URL(address).host}
          </span>
        </div>
      </section>
    </div>
  );
}
