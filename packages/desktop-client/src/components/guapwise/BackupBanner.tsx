import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { css } from '@emotion/css';

import { useForecast } from '#components/guapwise/forecast/forecastStore';
import { useMetadataPref } from '#hooks/useMetadataPref';

import { reminderKind } from './backupFolder';
import {
  canUseFolder,
  chooseFolder,
  saveCopy,
  saveCopyByHand,
} from './backupRunner';
import {
  updateBackupState,
  useBackupLive,
  useBackupState,
} from './backupStore';
import { useIsFirstMonthBusy } from './guides/FirstMonthCard';
import { gw } from './tokens';
import { DEMO_BUDGET_ID } from './useBackupKeeper';
import { useNow } from './useNow';

const button = css({
  border: 'none',
  borderRadius: 6,
  padding: '5px 12px',
  '@media (pointer: coarse)': { minHeight: 36 },
  fontFamily: 'inherit',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  '&:disabled': { opacity: 0.6, cursor: 'default' },
});

/**
 * A slim note on the Budget about backups. It speaks up when the browser
 * wants a tap before it lets GuapWise write to the backup folder, when the
 * folder is gone, and once a week or so when no copy has been saved: to
 * pick a folder where the browser can use one, otherwise to save a copy by
 * hand.
 */
export function BackupBanner({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const [budgetId] = useMetadataPref('id');
  const [budgetName] = useMetadataPref('budgetName');
  const [cloudFileId] = useMetadataPref('cloudFileId');
  const state = useBackupState();
  const live = useBackupLive();
  const { status } = useForecast();
  const isFirstMonthBusy = useIsFirstMonthBusy();
  const now = useNow();
  const [isBusy, setIsBusy] = useState(false);

  if (!budgetId || budgetId === DEMO_BUDGET_ID || status.active) return null;

  const budget = { id: budgetId, name: budgetName };
  const hasFolder = Boolean(state.folderName);

  let message: string | null = null;
  let action: { label: string; run: () => Promise<unknown> } | null = null;
  let later = false;

  if (hasFolder && live.problem === 'folder-gone') {
    message = t(
      'GuapWise cannot reach your backup folder any more. Choose it again to keep the daily copies going.',
    );
    action = { label: t('Choose folder'), run: () => chooseFolder(budget) };
  } else if (hasFolder && live.needsPermission) {
    message = t(
      'Your browser wants a tap before GuapWise may save today\u2019s copy to your backup folder.',
    );
    action = {
      label: t('Allow'),
      run: () => saveCopy(budget, { isTap: true }),
    };
  } else if (!isFirstMonthBusy) {
    const kind = reminderKind({
      hasFolder,
      canUseFolder: canUseFolder(),
      lastCopyAt: state.lastCopyAt[budgetId],
      firstSeenAt: state.firstSeenAt[budgetId],
      snoozedAt: state.snoozedAt,
      isOff: state.remindersOff,
      isDemo: false,
      isOnServer: Boolean(cloudFileId),
      now: now.getTime(),
    });
    if (kind === 'choose-folder') {
      message = t(
        'Your budget lives only in this browser. Pick a folder and GuapWise saves a daily copy there.',
      );
      action = { label: t('Choose folder'), run: () => chooseFolder(budget) };
      later = true;
    } else if (kind === 'save-copy') {
      message = t(
        'It has been a while since you saved a copy of your budget. Keep one somewhere safe.',
      );
      action = {
        label: t('Save a copy'),
        run: () => saveCopyByHand(budget, t('Save a copy of your budget')),
      };
      later = true;
    }
  }

  if (!message || !action) return null;
  const { label, run } = action;

  async function onAction() {
    setIsBusy(true);
    try {
      await run();
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        flexShrink: 0,
        padding: compact ? '14px 16px' : '8px 14px',
        margin: 0,
        // On a phone, a soft card like the ones around it
        borderRadius: compact ? 22 : 8,
        border: compact ? 0 : `1px solid ${gw.line}`,
        background: gw.surface,
        color: gw.text,
        fontSize: 13.5,
        flexWrap: compact ? 'wrap' : 'nowrap',
      }}
    >
      <span style={{ flex: compact ? '1 1 100%' : 1, minWidth: 0 }}>
        {message}
      </span>
      <button
        type="button"
        className={button}
        style={{ background: gw.gold, color: gw.onGold }}
        disabled={isBusy}
        onClick={() => void onAction()}
      >
        {label}
      </button>
      {later && (
        <button
          type="button"
          className={button}
          style={{ background: 'transparent', color: gw.muted }}
          onClick={() =>
            updateBackupState(current => ({
              ...current,
              snoozedAt: Date.now(),
            }))
          }
        >
          <Trans>Later</Trans>
        </button>
      )}
    </div>
  );
}
