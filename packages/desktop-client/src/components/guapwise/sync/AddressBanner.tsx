import { Trans } from 'react-i18next';

import { css } from '@emotion/css';
import { useLocalStorage } from 'usehooks-ts';

import { useIsDemo } from '#components/guapwise/demo';
import { gw } from '#components/guapwise/tokens';
import { useNow } from '#components/guapwise/useNow';
import { useIsSharedServer, useServerURL } from '#components/ServerContext';
import { useMetadataPref } from '#hooks/useMetadataPref';

import { isOldAddress, useSharedServer } from './sharedServer';
import { useOpenSync } from './SyncSettings';

const button = css({
  border: 'none',
  borderRadius: 6,
  padding: '5px 12px',
  '@media (pointer: coarse)': { minHeight: 36 },
  fontFamily: 'inherit',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
});

/**
 * At GuapWise's old address: the way to the new one. A browser keeps what an
 * address saved apart from every other address, so a budget gets there by
 * signing in, first here and then there.
 */
export function AddressBanner({ compact = false }: { compact?: boolean }) {
  const server = useSharedServer();
  const serverURL = useServerURL();
  const isSignedIn = useIsSharedServer();
  const isDemo = useIsDemo();
  const [cloudFileId] = useMetadataPref('cloudFileId');
  const openSync = useOpenSync();
  const [hiddenUntil, setHiddenUntil] = useLocalStorage(
    'guapwise-address-note-until',
    0,
  );
  const now = useNow().getTime();

  if (!isOldAddress(window.location) || isDemo || !server) return null;
  if (serverURL && !isSignedIn) return null;
  if (hiddenUntil > now) return null;

  const isThereToo = isSignedIn && Boolean(cloudFileId);
  const address = new URL(server.url).host;

  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        flexShrink: 0,
        padding: compact ? '14px 16px' : '10px 12px 10px 18px',
        borderRadius: compact ? 22 : 16,
        background: gw.surface,
        color: gw.text,
        fontSize: 13.5,
        flexWrap: compact ? 'wrap' : 'nowrap',
      }}
    >
      <span style={{ flex: compact ? '1 1 100%' : 1, minWidth: 0 }}>
        {isThereToo ? (
          <Trans>
            Your budget is at <strong>{{ address } as never}</strong> too. Sign
            in there with the same email.
          </Trans>
        ) : (
          <Trans>
            GuapWise has moved to <strong>{{ address } as never}</strong>. Sign
            in here first, and your budget comes along.
          </Trans>
        )}
      </span>
      <button
        type="button"
        className={button}
        style={{ background: gw.gold, color: gw.onGold }}
        onClick={() => {
          if (isThereToo) window.location.assign(server.url);
          else openSync();
        }}
      >
        {isThereToo ? <Trans>Go there</Trans> : <Trans>Take it along</Trans>}
      </button>
      {!isThereToo && (
        <button
          type="button"
          className={button}
          style={{ background: 'transparent', color: gw.muted }}
          onClick={() => setHiddenUntil(Date.now() + 3 * 24 * 60 * 60 * 1000)}
        >
          <Trans>Later</Trans>
        </button>
      )}
    </div>
  );
}
