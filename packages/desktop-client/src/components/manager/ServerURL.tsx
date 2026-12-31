import React from 'react';
import { Trans } from 'react-i18next';

import { Text } from '@actual-app/components/text';
import { View } from '@actual-app/components/view';

import { Link } from '#components/common/Link';
import { useSharedServer } from '#components/guapwise/sync/sharedServer';
import { useOpenSync } from '#components/guapwise/sync/SyncSettings';
import { useIsSharedServer, useServerURL } from '#components/ServerContext';
import { useSelector } from '#redux';

export function ServerURL() {
  const url = useServerURL();
  const isShared = useIsSharedServer();
  const sharedServer = useSharedServer();
  const openSync = useOpenSync();
  const email = useSelector(state => state.user.data?.userName);

  return (
    <View
      style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        justifyContent: 'center',
        flexDirection: 'row',
        marginBottom: 'calc(15px + env(safe-area-inset-bottom))',
        zIndex: 5000,
      }}
    >
      <Text>
        {isShared ? (
          email && <Trans>Signed in as {{ email }}</Trans>
        ) : url ? (
          <Trans>
            Using server: <strong>{url}</strong>
          </Trans>
        ) : (
          <Trans>Using this device only</Trans>
        )}
      </Text>
      {isShared ? (
        email && (
          <Link
            variant="text"
            onClick={() => openSync('sign-out')}
            style={{ marginLeft: 15 }}
          >
            <Trans>Sign out</Trans>
          </Link>
        )
      ) : (
        <Link variant="internal" to="/config-server" style={{ marginLeft: 15 }}>
          {url ? (
            <Trans>Change</Trans>
          ) : sharedServer ? (
            <Trans>Use my own server</Trans>
          ) : (
            <Trans>Set up sync</Trans>
          )}
        </Link>
      )}
    </View>
  );
}
