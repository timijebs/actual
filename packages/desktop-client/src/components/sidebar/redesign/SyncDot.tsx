import { useTranslation } from 'react-i18next';

import { theme } from '@actual-app/components/theme';
import { radius } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';

import { gw } from '#components/guapwise/tokens';

export type SyncDotStatus = 'synced' | 'error' | 'pending' | 'soon';

export function useSyncDotLabel(status: SyncDotStatus | null): string | null {
  const { t } = useTranslation();

  const labels: Record<SyncDotStatus, string> = {
    synced: t('Synced'),
    error: t('Sync error'),
    pending: t('Syncing'),
    soon: t('Reconnect soon'),
  };

  return status == null ? null : labels[status];
}

type SyncDotProps = {
  status: SyncDotStatus;
  /** Hover text; the plain status word when left out. */
  title?: string | undefined;
};

/**
 * GuapWise: a tick for a synced account, a gold "!" when its bank link
 * runs out soon, a red "!" when the last sync failed or the link stopped,
 * and a small dot while it is syncing.
 */
export function SyncDot({ status, title }: SyncDotProps) {
  const statusLabel = useSyncDotLabel(status);
  const label = title ?? statusLabel;

  if (status === 'pending') {
    return (
      <View
        aria-hidden
        title={label ?? undefined}
        style={{
          width: 7,
          height: 7,
          borderRadius: radius.pill,
          flexShrink: 0,
          backgroundColor: theme.sidebarItemBackgroundPending,
        }}
      />
    );
  }

  return (
    <View aria-hidden title={label ?? undefined} style={{ flexShrink: 0 }}>
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{
          display: 'block',
          color:
            status === 'synced'
              ? theme.sidebarTextPositive
              : status === 'soon'
                ? gw.gold
                : theme.sidebarTextFailed,
        }}
      >
        {status === 'synced' ? (
          <path d="M5 12l5 5L20 7" />
        ) : (
          <>
            <path d="M12 5v9" />
            <path d="M12 19v.5" />
          </>
        )}
      </svg>
    </View>
  );
}
