import { Trans, useTranslation } from 'react-i18next';
import { Navigate } from 'react-router';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';

import { closeBudget } from '#budgetfiles/budgetfilesSlice';
import { GuapwiseLogo } from '#components/guapwise/GuapwiseLogo';
import { useSharedServer } from '#components/guapwise/sync/sharedServer';
import { useOpenSync } from '#components/guapwise/sync/SyncSettings';
import { gw } from '#components/guapwise/tokens';
import { useBankAlerts } from '#components/guapwise/useBankStatus';
import { useUndoAvailability } from '#components/guapwise/useUndoAvailability';
import { MOBILE_NAV_SPACE } from '#components/mobile/MobileNavTabs';
import { Page } from '#components/Page';
import { useIsSharedServer } from '#components/ServerContext';
import { useMetadataPref } from '#hooks/useMetadataPref';
import { useNavigate } from '#hooks/useNavigate';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { useUndo } from '#hooks/useUndo';
import { useDispatch, useSelector } from '#redux';

import { Switch } from './FormRows';
import {
  LinkRow,
  PAGE_SIDE,
  PhoneCard,
  phoneRowClass,
  pressable,
  RowText,
  RowTile,
} from './ui';

/** Everything that isn't needed every day, one tap away from any screen. */
export function PhoneMore() {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [budgetName] = useMetadataPref('budgetName');
  const [privacyPref, setPrivacyPref] = useSyncedPref('isPrivacyEnabled');
  const isHidden = String(privacyPref) === 'true';
  const bankAlerts = useBankAlerts();
  const isSignedIn = useIsSharedServer();
  const sharedServer = useSharedServer();
  const openSync = useOpenSync();
  const { undo, redo } = useUndo();
  const { canUndo, canRedo } = useUndoAvailability();
  const email = useSelector(state => state.user.data?.userName);

  if (!isNarrowWidth) {
    return <Navigate to="/budget" replace />;
  }

  return (
    <Page header={t('More')} padding={0}>
      <div
        style={{
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          padding: `4px ${PAGE_SIDE}px ${MOBILE_NAV_SPACE}`,
          color: gw.text,
          fontFamily: gw.font,
        }}
      >
        <PhoneCard
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: 14,
          }}
        >
          <GuapwiseLogo size={44} />
          <RowText title={budgetName ?? ''} note={t('The budget you are in')} />
          <button
            type="button"
            onClick={() => void dispatch(closeBudget())}
            className={pressable}
            style={{
              flexShrink: 0,
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 15,
              background: gw.surfaceRaised,
              fontSize: 14,
              fontWeight: 600,
            }}
          >
            <Trans>Switch</Trans>
          </button>
        </PhoneCard>

        <PhoneCard>
          <LinkRow
            icon="repeat"
            data-guide="phone-bills"
            title={t('Bills and repeats')}
            note={t('Payments that come back')}
            onClick={() => navigate('/schedules')}
          />
          <LinkRow
            icon="accounts"
            title={t('Bank connections')}
            note={
              bankAlerts.length > 0
                ? t('Something needs your attention')
                : t('Payments that arrive by themselves')
            }
            noteColour={bankAlerts.length > 0 ? gw.gold : undefined}
            onClick={() => navigate('/bank-sync')}
          />
          <LinkRow
            icon="shop"
            title={t('Payees')}
            note={t('Shops and people you pay')}
            onClick={() => navigate('/payees')}
          />
          <LinkRow
            icon="bolt"
            title={t('Rules')}
            note={t('Sort payments automatically')}
            onClick={() => navigate('/rules')}
          />
        </PhoneCard>

        <PhoneCard>
          <LinkRow
            icon="undo"
            data-guide="phone-undo"
            title={t('Undo')}
            note={
              canUndo
                ? t('Takes back your last change')
                : t('Nothing to take back right now')
            }
            hasArrow={false}
            disabled={!canUndo}
            onClick={undo}
          />
          {canRedo && (
            <LinkRow
              icon="redo"
              title={t('Redo')}
              note={t('Brings back what you took back')}
              hasArrow={false}
              onClick={redo}
            />
          )}
        </PhoneCard>

        <PhoneCard>
          <button
            type="button"
            role="switch"
            aria-checked={isHidden}
            aria-label={t('Hide amounts')}
            data-guide="phone-hide-amounts"
            onClick={() => setPrivacyPref(String(!isHidden))}
            className={`${pressable} ${phoneRowClass}`}
          >
            <RowTile icon="eye" />
            <RowText
              title={t('Hide amounts')}
              note={t('When others can see your screen')}
            />
            <Switch isOn={isHidden} />
          </button>
          <LinkRow
            icon="book"
            title={t('Guides')}
            note={t('Everything explained, step by step')}
            onClick={() => navigate('/guides')}
          />
          {(isSignedIn || sharedServer) && (
            <LinkRow
              icon="cloud"
              title={t('Laptop and phone')}
              note={
                isSignedIn
                  ? (email ?? undefined)
                  : t('The same budget on every device')
              }
              onClick={() => {
                if (isSignedIn) void navigate('/settings/general');
                else openSync();
              }}
            />
          )}
          <LinkRow
            icon="gear"
            title={t('Settings')}
            onClick={() => navigate('/settings')}
          />
        </PhoneCard>
      </div>
    </Page>
  );
}
