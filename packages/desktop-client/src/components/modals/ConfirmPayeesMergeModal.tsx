import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { send } from '@actual-app/core/platform/client/connection';
import type { PayeeMergeInfo } from '@actual-app/core/server/payees/app';

import { gw } from '#components/guapwise/tokens';
import { MobileSheet } from '#components/mobile/MobileSheet';
import type { Modal as ModalType } from '#modals/modalsSlice';

type ConfirmPayeesMergeModalProps = Extract<
  ModalType,
  { name: 'confirm-payees-merge' }
>['options'];

/** The name used most, and the first chosen one when several are. */
export function pickNameToKeep(payees: readonly PayeeMergeInfo[]) {
  return payees.reduce<PayeeMergeInfo | null>(
    (best, payee) => (best && best.payments >= payee.payments ? best : payee),
    null,
  );
}

/** GuapWise: one shop under several names. Which name stays? */
export function ConfirmPayeesMergeModal({
  payeeIds,
  onConfirm,
}: ConfirmPayeesMergeModalProps) {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const [payees, setPayees] = useState<PayeeMergeInfo[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [shouldRemember, setShouldRemember] = useState(true);

  useEffect(() => {
    let isStale = false;
    void send('guapwise/payees-merge-info', { ids: payeeIds }).then(result => {
      if (!isStale) {
        setPayees(result);
      }
    });
    return () => {
      isStale = true;
    };
  }, [payeeIds]);

  const keptId =
    picked ?? (payees ? (pickNameToKeep(payees)?.id ?? null) : null);
  const others = (payees ?? []).filter(({ id }) => id !== keptId);
  const canRemember = others.some(({ isBankName }) => isBankName);
  const buttonStyle = isNarrowWidth
    ? { flex: 1, minHeight: 48, fontSize: 15 }
    : { minHeight: 34, padding: '0 18px' };

  return (
    <MobileSheet
      name="confirm-payees-merge"
      title={t('Which name do you want to keep?')}
      isLoading={payees == null}
    >
      {({ close }) => (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            padding: isNarrowWidth ? '0 16px 16px' : '6px 0 0',
            color: gw.text,
            fontSize: 14,
          }}
        >
          <div
            role="radiogroup"
            aria-label={t('Which name do you want to keep?')}
            style={{
              borderRadius: 12,
              border: `1px solid ${gw.line}`,
              background: gw.surfaceRaised,
              maxHeight: isNarrowWidth ? undefined : 300,
              overflowY: 'auto',
            }}
          >
            {(payees ?? []).map((payee, index) => (
              <label
                key={payee.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  minHeight: 46,
                  padding: '4px 14px',
                  borderTop: index > 0 ? `1px solid ${gw.line}` : undefined,
                  background: payee.id === keptId ? gw.goldSoft : undefined,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="payee-to-keep"
                  checked={payee.id === keptId}
                  onChange={() => setPicked(payee.id)}
                  style={{ accentColor: gw.gold, width: 16, height: 16 }}
                />
                <span style={{ flex: 1, overflowWrap: 'anywhere' }}>
                  {payee.name}
                </span>
                <span style={{ color: gw.muted, fontSize: 13 }}>
                  {payee.payments === 1
                    ? t('1 payment')
                    : t('{{count}} payments', { count: payee.payments })}
                </span>
              </label>
            ))}
          </div>

          <div style={{ color: gw.muted, lineHeight: 1.45 }}>
            <Trans>
              Every payment gets this name, and the other names go away. Rules
              for them move along.
            </Trans>
          </div>

          {canRemember && (
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                lineHeight: 1.45,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={shouldRemember}
                onChange={event => setShouldRemember(event.target.checked)}
                style={{ accentColor: gw.gold, width: 16, height: 16 }}
              />
              <span>
                <Trans>
                  Also use this name when your bank writes one of the others
                </Trans>
              </span>
            </label>
          )}

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <Button onPress={close} style={buttonStyle}>
              <Trans>Cancel</Trans>
            </Button>
            <Button
              variant="primary"
              isDisabled={keptId == null || others.length === 0}
              onPress={() => {
                if (keptId != null) {
                  void onConfirm({
                    targetId: keptId,
                    mergeIds: others.map(({ id }) => id),
                    rememberNames: canRemember && shouldRemember,
                  });
                }
                close();
              }}
              style={buttonStyle}
            >
              <Trans>Merge</Trans>
            </Button>
          </div>
        </div>
      )}
    </MobileSheet>
  );
}
