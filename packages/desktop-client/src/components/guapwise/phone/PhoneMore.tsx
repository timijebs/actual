import { Trans, useTranslation } from 'react-i18next';
import { Navigate } from 'react-router';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';

import { closeBudget } from '#budgetfiles/budgetfilesSlice';
import { GuapwiseLogo } from '#components/guapwise/GuapwiseLogo';
import { gw } from '#components/guapwise/tokens';
import { useBankAlerts } from '#components/guapwise/useBankStatus';
import { MOBILE_NAV_SPACE } from '#components/mobile/MobileNavTabs';
import { Page } from '#components/Page';
import { useMetadataPref } from '#hooks/useMetadataPref';
import { useNavigate } from '#hooks/useNavigate';
import { useSyncedPref } from '#hooks/useSyncedPref';
import { useDispatch } from '#redux';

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
              note={t('For when someone looks over your shoulder')}
            />
            <Switch isOn={isHidden} />
          </button>
          <LinkRow
            icon="book"
            title={t('Guides')}
            note={t('Everything explained, step by step')}
            onClick={() => navigate('/guides')}
          />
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

function Switch({ isOn }: { isOn: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{
        position: 'relative',
        width: 48,
        height: 28,
        flexShrink: 0,
        borderRadius: 999,
        background: isOn ? gw.gold : gw.tile,
        transition: 'background 150ms',
      }}
    >
      <span
        style={{
          position: 'absolute',
          top: 4,
          left: isOn ? 24 : 4,
          width: 20,
          height: 20,
          borderRadius: 999,
          background: isOn ? gw.onGold : gw.white,
          transition: 'left 150ms',
        }}
      />
    </span>
  );
}
