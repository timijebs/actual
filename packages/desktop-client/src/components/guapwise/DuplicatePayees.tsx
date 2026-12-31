import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { send } from '@actual-app/core/platform/client/connection';
import {
  DIFFERENT_PAYEES_PREFIX,
  findDuplicatePayees,
  readDifferentPayees,
} from '@actual-app/core/shared/guapwise-duplicate-payees';
import type { PayeeEntity } from '@actual-app/core/types/models';
import { useQueryClient } from '@tanstack/react-query';
import { v4 as uuidv4 } from 'uuid';

import { MobileSheet } from '#components/mobile/MobileSheet';
import { usePayees } from '#hooks/usePayees';
import { useSyncedPrefs } from '#hooks/useSyncedPrefs';
import { useUndo } from '#hooks/useUndo';
import { pushModal } from '#modals/modalsSlice';
import { payeeQueries } from '#payees';
import { useDispatch } from '#redux';

import { gw } from './tokens';

/** So many names show at first; a bank can write one shop in twenty ways. */
const NAMES_SHOWN = 4;

function useDuplicatePayees() {
  const { data: payees = [] } = usePayees();
  const [prefs] = useSyncedPrefs();
  return findDuplicatePayees(
    // Your own accounts are in the list too, and can't be merged
    payees.filter(payee => !payee.transfer_acct),
    readDifferentPayees(prefs),
  );
}

/** One line above the payees, only there when something looks double. */
export function DuplicatePayeesBar() {
  const { isNarrowWidth } = useResponsive();
  const dispatch = useDispatch();
  const groups = useDuplicatePayees();

  if (groups.length === 0) {
    return null;
  }

  return (
    <div
      data-testid="duplicate-payees-bar"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        flexShrink: 0,
        padding: isNarrowWidth ? '10px 10px 10px 16px' : '8px 8px 8px 14px',
        margin: isNarrowWidth ? '0 16px 10px' : undefined,
        background: gw.lilacSoft,
        borderRadius: isNarrowWidth ? 18 : 14,
        color: gw.text,
        fontSize: 14,
        lineHeight: 1.4,
      }}
    >
      <span style={{ flex: 1 }}>
        {groups.length === 1 ? (
          <Trans>One payee seems to be here under several names.</Trans>
        ) : (
          <Trans>
            {{ number: groups.length }} payees seem to be here under several
            names.
          </Trans>
        )}
      </span>
      <Button
        data-guide="duplicate-payees"
        onPress={() =>
          dispatch(pushModal({ modal: { name: 'guapwise-duplicate-payees' } }))
        }
        style={
          isNarrowWidth
            ? { minHeight: 40, padding: '0 16px', fontSize: 15 }
            : { minHeight: 30, padding: '0 14px' }
        }
      >
        <Trans>Have a look</Trans>
      </Button>
    </div>
  );
}

/** Every group of names that look alike. The user decides, one by one. */
export function DuplicatePayeesModal() {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const groups = useDuplicatePayees();

  return (
    <MobileSheet
      name="guapwise-duplicate-payees"
      title={t('Are these the same?')}
    >
      {({ close }) => (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            width: isNarrowWidth ? undefined : 460,
            maxWidth: '100%',
            boxSizing: 'border-box',
            padding: isNarrowWidth ? '0 16px 24px' : '6px 0 0',
            color: gw.text,
            fontSize: 14,
          }}
        >
          {groups.length === 0 ? (
            <>
              <div style={{ textAlign: 'center', padding: '10px 0' }}>
                <Trans>That was all. No other names look alike.</Trans>
              </div>
              <Button
                variant="primary"
                onPress={close}
                style={{ minHeight: 40, alignSelf: 'center', minWidth: 120 }}
              >
                <Trans>Done</Trans>
              </Button>
            </>
          ) : (
            <>
              <div style={{ color: gw.muted, lineHeight: 1.45 }}>
                <Trans>
                  These names look alike. Nothing changes until you merge them.
                </Trans>
              </div>
              {groups.map(group => (
                <DuplicateGroup key={group[0].id} payees={group} />
              ))}
            </>
          )}
        </div>
      )}
    </MobileSheet>
  );
}

function DuplicateGroup({ payees }: { payees: PayeeEntity[] }) {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const { showUndoNotification } = useUndo();
  const [, setPrefs] = useSyncedPrefs();
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [isOpen, setIsOpen] = useState(false);

  const canChoose = payees.length > 2;
  const chosen = payees.filter(({ id }) => !left.has(id));
  const hidden = isOpen ? 0 : payees.length - NAMES_SHOWN;
  // One more line takes no more room than the button for it
  const shown = hidden > 1 ? payees.slice(0, NAMES_SHOWN) : payees;
  const buttonStyle = isNarrowWidth
    ? { flex: 1, minHeight: 44, fontSize: 15 }
    : { minHeight: 32, padding: '0 14px' };

  function toggle(id: string) {
    const next = new Set(left);
    if (!next.delete(id)) {
      next.add(id);
    }
    setLeft(next);
  }

  function merge() {
    dispatch(
      pushModal({
        modal: {
          name: 'confirm-payees-merge',
          options: {
            payeeIds: chosen.map(({ id }) => id),
            onConfirm: async choice => {
              const kept = payees.find(({ id }) => id === choice.targetId);
              await send('payees-merge', choice);
              await queryClient.invalidateQueries({
                queryKey: payeeQueries.lists(),
              });
              showUndoNotification({
                message: t('Merged into {{name}}', { name: kept?.name }),
              });
            },
          },
        },
      }),
    );
  }

  function keepApart() {
    setPrefs({
      [`${DIFFERENT_PAYEES_PREFIX}${uuidv4()}`]: JSON.stringify(
        payees.map(({ id }) => id),
      ),
    });
    showUndoNotification({ message: t('Kept apart') });
  }

  return (
    <section
      data-testid="duplicate-payees-group"
      aria-label={payees[0].name}
      style={{
        borderRadius: 12,
        border: `1px solid ${gw.line}`,
        background: gw.surfaceRaised,
        overflow: 'hidden',
        flexShrink: 0,
      }}
    >
      {shown.map(({ id, name }) => {
        const text = (
          <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            {name}
          </span>
        );
        const style = {
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          minHeight: isNarrowWidth ? 42 : 34,
          padding: '4px 14px',
          borderBottom: `1px solid ${gw.line}`,
          lineHeight: 1.35,
        } as const;
        return canChoose ? (
          <label key={id} style={{ ...style, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={!left.has(id)}
              onChange={() => toggle(id)}
              style={{
                accentColor: gw.gold,
                width: 16,
                height: 16,
                margin: 0,
                flexShrink: 0,
              }}
            />
            {text}
          </label>
        ) : (
          <div key={id} style={style}>
            {text}
          </div>
        );
      })}
      {shown.length < payees.length && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          style={{
            width: '100%',
            minHeight: isNarrowWidth ? 42 : 34,
            padding: '4px 14px',
            border: 0,
            borderBottom: `1px solid ${gw.line}`,
            background: 'transparent',
            color: gw.lilac,
            font: 'inherit',
            textAlign: 'left',
            cursor: 'pointer',
          }}
        >
          <Trans>Show {{ number: hidden }} more</Trans>
        </button>
      )}
      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          gap: 10,
          padding: 10,
        }}
      >
        <Button onPress={keepApart} style={buttonStyle}>
          <Trans>Not the same</Trans>
        </Button>
        <Button
          variant="primary"
          isDisabled={chosen.length < 2}
          onPress={merge}
          style={buttonStyle}
        >
          <Trans>Merge…</Trans>
        </Button>
      </div>
    </section>
  );
}
