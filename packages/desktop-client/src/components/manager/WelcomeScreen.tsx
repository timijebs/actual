import React, { useState } from 'react';
import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { Paragraph } from '@actual-app/components/paragraph';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { css, keyframes } from '@emotion/css';

import { createBudget } from '#budgetfiles/budgetfilesSlice';
import { GuapwiseLogo } from '#components/guapwise/GuapwiseLogo';
import { useSharedServer } from '#components/guapwise/sync/sharedServer';
import { useOpenSync } from '#components/guapwise/sync/SyncSettings';
import { useServerURL } from '#components/ServerContext';
import { useNavigate } from '#hooks/useNavigate';
import { useReducedMotion } from '#hooks/useReducedMotion';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

const fadeInUp = keyframes({
  from: { opacity: 0, transform: 'translateY(12px)' },
  to: { opacity: 1, transform: 'translateY(0)' },
});

function entrance(delay: number) {
  return css({
    animationName: fadeInUp,
    animationDuration: '500ms',
    animationTimingFunction: 'ease-out',
    animationFillMode: 'backwards',
    animationDelay: `${delay}ms`,
  });
}

export function WelcomeScreen() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const serverURL = useServerURL();
  const sharedServer = useSharedServer();
  const openSync = useOpenSync();
  const [isWithoutAccount, setIsWithoutAccount] = useState(false);
  // Where a shared server answers, signing in comes first: the same budget
  // on every device is the default
  const isSignInFirst = sharedServer != null && !serverURL && !isWithoutAccount;
  const { isNarrowWidth } = useResponsive();
  const isReducedMotion = useReducedMotion();

  const entranceClass = (delay: number) =>
    isReducedMotion ? undefined : entrance(delay);

  const buttonStyle = {
    fontSize: 15,
    padding: '12px 15px',
    flexShrink: 0,
    ...(isNarrowWidth && { minHeight: styles.mobileMinHeight }),
  };

  return (
    <View
      style={{
        alignItems: 'center',
        gap: isNarrowWidth ? 25 : 12,
        width: '100%',
        maxWidth: 480,
        fontSize: 15,
        maxHeight: '100%',
        overflowY: 'auto',
        paddingTop: 20,
        // Keep the last line clear of the absolutely-positioned
        // server bar at the bottom of the screen.
        paddingBottom: 'calc(45px + env(safe-area-inset-bottom))',
      }}
    >
      <View
        className={entranceClass(0)}
        style={{ alignItems: 'center', gap: 10, flexShrink: 0 }}
      >
        <GuapwiseLogo size={56} />
        <Text style={{ ...styles.veryLargeText, textAlign: 'center' }}>
          <Trans>Welcome to GuapWise</Trans>
        </Text>
        <Text
          style={{
            color: theme.pageTextLight,
            textAlign: 'center',
            fontStyle: 'italic',
          }}
        >
          <Trans>Give your money a purpose</Trans>
        </Text>
      </View>

      <View
        className={entranceClass(150)}
        style={{ alignItems: 'center', flexShrink: 0 }}
      >
        <Paragraph
          style={{ textAlign: 'center', maxWidth: 400, marginBottom: 0 }}
        >
          {isSignInFirst ? (
            <Trans>
              Sign in with your email and see your budget on laptop and phone.
            </Trans>
          ) : isWithoutAccount ? (
            <Trans>Your budget stays on this device only.</Trans>
          ) : (
            <Trans>
              Start fresh, or bring your budget over in about a minute.
            </Trans>
          )}
        </Paragraph>
      </View>

      <View
        className={entranceClass(300)}
        style={{
          width: '100%',
          maxWidth: 400,
          gap: 10,
          flexShrink: 0,
          marginTop: 10,
        }}
      >
        {isSignInFirst ? (
          <>
            <Button
              variant="primary"
              autoFocus={!isNarrowWidth}
              style={buttonStyle}
              onPress={() => openSync()}
            >
              <Trans>Sign in with my email</Trans>
            </Button>
            <Button
              style={buttonStyle}
              onPress={() => dispatch(createBudget({ demoMode: true }))}
            >
              <Trans>Try the demo</Trans>
            </Button>
            <Button
              variant="bare"
              style={{ ...buttonStyle, color: theme.pageTextLight }}
              onPress={() => setIsWithoutAccount(true)}
            >
              <Trans>Use without an account</Trans>
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="primary"
              autoFocus={!isNarrowWidth}
              style={buttonStyle}
              onPress={() => dispatch(createBudget({}))}
            >
              <Trans>Start a new budget</Trans>
            </Button>
            <Button
              variant="primary"
              style={buttonStyle}
              onPress={() => dispatch(pushModal({ modal: { name: 'import' } }))}
            >
              <Trans>Bring my budget over</Trans>
            </Button>
            <Button
              style={buttonStyle}
              onPress={() => dispatch(createBudget({ demoMode: true }))}
            >
              <Trans>Try the demo</Trans>
            </Button>
            {sharedServer && !serverURL && (
              <Button style={buttonStyle} onPress={() => openSync()}>
                <Trans>Sign in with my email instead</Trans>
              </Button>
            )}
            {!serverURL && !sharedServer && (
              <Button
                style={buttonStyle}
                onPress={() => navigate('/config-server')}
              >
                <Trans>Connect to my own server</Trans>
              </Button>
            )}
          </>
        )}
      </View>

      <View
        className={entranceClass(450)}
        style={{
          alignItems: 'center',
          gap: isNarrowWidth ? 12 : 5,
          flexShrink: 0,
          marginTop: 10,
        }}
      />
    </View>
  );
}
