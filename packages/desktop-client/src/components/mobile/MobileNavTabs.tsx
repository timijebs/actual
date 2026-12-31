import React, { useEffect } from 'react';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useMatch } from 'react-router';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';

import { PhoneIcon } from '#components/guapwise/phone/icons';
import type { PhoneIconName } from '#components/guapwise/phone/icons';
import { pressable } from '#components/guapwise/phone/ui';
import { gw } from '#components/guapwise/tokens';
import { useAccount } from '#hooks/useAccount';
import { pushModal } from '#modals/modalsSlice';
import { setNotificationInset } from '#notifications/notificationsSlice';
import { useDispatch } from '#redux';

/** The bar itself, without the strip an iPhone keeps for its home line. */
export const MOBILE_NAV_HEIGHT = 64;

const NOTIFICATION_GAP = 12;

/** The room a screen leaves at its end, so the bar never covers anything. */
export const MOBILE_NAV_SPACE = `calc(${MOBILE_NAV_HEIGHT + 20}px + env(safe-area-inset-bottom, 0px))`;

/** The screens you reach from More, so More stays lit on them. */
const BEHIND_MORE = [
  '/schedules',
  '/payees',
  '/rules',
  '/tags',
  '/bank-sync',
  '/guides',
  '/settings',
  '/notifications',
];

const tabStyle: CSSProperties = {
  flex: '1 1 0',
  minWidth: 0,
  height: MOBILE_NAV_HEIGHT,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 4,
  fontSize: 11.5,
  fontWeight: 600,
  textAlign: 'center',
  userSelect: 'none',
};

/**
 * The phone's bottom bar: the four places, and the gold + to add a payment
 * from anywhere. It stays put, so a thumb always finds it.
 */
export function MobileNavTabs() {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const dispatch = useDispatch();

  useEffect(() => {
    if (!isNarrowWidth) {
      return;
    }
    dispatch(
      setNotificationInset({
        inset: { bottom: MOBILE_NAV_HEIGHT + NOTIFICATION_GAP },
      }),
    );
    return () => {
      dispatch(setNotificationInset(null));
    };
  }, [dispatch, isNarrowWidth]);

  if (!isNarrowWidth) {
    return null;
  }

  return (
    <nav
      aria-label={t('Main screens')}
      style={{
        position: 'fixed',
        zIndex: 100,
        left: 0,
        right: 0,
        bottom: 0,
        display: 'flex',
        padding: '0 6px env(safe-area-inset-bottom, 0px)',
        background: gw.sidebar,
        borderTop: `1px solid ${gw.surfaceRaised}`,
        fontFamily: gw.font,
      }}
    >
      <NavTab name={t('Budget')} path="/budget" icon="budget" />
      <NavTab
        name={t('Accounts')}
        path="/accounts"
        icon="accounts"
        guide="phone-accounts"
      />
      <AddTab />
      <NavTab name={t('Insights')} path="/reports" icon="insights" />
      <NavTab
        name={t('More')}
        path="/more"
        also={BEHIND_MORE}
        icon="more"
        guide="phone-more"
      />
    </nav>
  );
}

function NavTab({
  name,
  path,
  also = [],
  icon,
  guide,
}: {
  name: string;
  path: string;
  /** Other places that belong to this tab. */
  also?: string[];
  icon: PhoneIconName;
  /** The name "Show me" points at it by. */
  guide?: string;
}) {
  const { pathname } = useLocation();
  const isActive = [path, ...also].some(
    each => pathname === each || pathname.startsWith(`${each}/`),
  );
  return (
    <Link
      to={path}
      data-guide={guide}
      className={pressable}
      aria-current={isActive ? 'page' : undefined}
      style={{ ...tabStyle, color: isActive ? gw.gold : gw.muted }}
    >
      <PhoneIcon name={icon} size={23} />
      {name}
    </Link>
  );
}

/** The gold + in the middle. Inside an account it adds to that account. */
function AddTab() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const match = useMatch('/accounts/:id');
  const account = useAccount(match?.params.id ?? '');
  return (
    <button
      type="button"
      aria-label={t('Add a transaction')}
      data-guide="quick-add"
      onClick={() =>
        dispatch(
          pushModal({
            modal: {
              name: 'guapwise-quick-add',
              options: account ? { accountId: account.id } : {},
            },
          }),
        )
      }
      className={pressable}
      style={tabStyle}
    >
      <span
        style={{
          display: 'grid',
          placeItems: 'center',
          width: 54,
          height: 54,
          marginTop: -18,
          borderRadius: 19,
          background: gw.gold,
          color: gw.onGold,
          boxShadow: `0 0 0 5px ${gw.page}`,
        }}
      >
        <PhoneIcon name="plus" size={26} weight={2.6} />
      </span>
    </button>
  );
}
