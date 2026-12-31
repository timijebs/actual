import React, { useEffect, useState } from 'react';
import { Trans } from 'react-i18next';
import { animated, useTransition } from 'react-spring';

import { Block } from '@actual-app/components/block';
import { AnimatedLoading } from '@actual-app/components/icons/AnimatedLoading';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';

import { useSelector } from '#redux';

import { Background } from './Background';

type AppBackgroundProps = {
  isLoading?: boolean;
};

/** GuapWise: what to do when opening takes long, said only after a while. */
function SlowNote() {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), 15_000);
    return () => clearTimeout(timer);
  }, []);

  return isSlow ? (
    <Block
      role="status"
      style={{ marginTop: 20, maxWidth: 320, textAlign: 'center' }}
    >
      <Trans>
        On a slow connection the first time can take a few minutes. If it never
        opens, close every GuapWise tab and try again.
      </Trans>
    </Block>
  ) : null;
}

export function AppBackground({ isLoading }: AppBackgroundProps) {
  const loadingText = useSelector(state => state.app.loadingText);
  const showLoading = isLoading || loadingText !== null;
  const transitions = useTransition(loadingText, {
    from: { opacity: 0, transform: 'translateY(-100px)' },
    enter: { opacity: 1, transform: 'translateY(0)' },
    leave: { opacity: 0, transform: 'translateY(100px)' },
  });

  return (
    <>
      <Background />

      {showLoading &&
        transitions((style, item) => (
          <animated.div key={item} style={style}>
            <View
              className={css({
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                padding: 50,
                paddingTop: 200,
                color: theme.pageText,
                alignItems: 'center',
              })}
            >
              <Block style={{ marginBottom: 20, fontSize: 18 }}>
                {loadingText}
              </Block>
              <AnimatedLoading width={25} color={theme.pageText} />
            </View>
          </animated.div>
        ))}
      {loadingText !== null && (
        <View
          style={{
            position: 'absolute',
            top: 290,
            left: 0,
            right: 0,
            alignItems: 'center',
            color: theme.pageText,
          }}
        >
          <SlowNote />
        </View>
      )}
    </>
  );
}
