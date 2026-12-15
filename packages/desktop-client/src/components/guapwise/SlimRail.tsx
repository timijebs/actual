import { useRef } from 'react';
import type { ComponentType, SVGProps } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, useMatch } from 'react-router';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { SvgAdd, SvgCog, SvgCreditCard } from '@actual-app/components/icons/v1';
import { SvgArrowButtonRight1 } from '@actual-app/components/icons/v2';
import { styles } from '@actual-app/components/styles';
import { Tooltip } from '@actual-app/components/tooltip';
import { css } from '@emotion/css';

import { closeBudget } from '#budgetfiles/budgetfilesSlice';
import { GuapwiseLogoTile } from '#components/guapwise/GuapwiseLogo';
import { gw } from '#components/guapwise/tokens';
import { getSidebarMenuItemPath } from '#components/sidebar/sidebarMenu';
import { useSidebar } from '#components/sidebar/SidebarProvider';
import { useSidebarMenuItemDetails } from '#components/sidebar/useSidebarMenuItemDetails';
import { useGlobalPref } from '#hooks/useGlobalPref';
import { useLocalPref } from '#hooks/useLocalPref';
import { useSidebarMenu } from '#hooks/useSidebarMenu';
import { replaceModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import { isTouchDevice } from '#util/isTouchDevice';

export const SLIM_RAIL_WIDTH = 64;

/** How long the pointer rests on the arrow before the sidebar slides out. */
const PEEK_DELAY_MS = 200;

/**
 * True while the slim rail stands in for the hidden sidebar. Narrow screens
 * have a phone layout of their own, and a very small desktop window keeps
 * the menu button in the page header instead.
 */
export function useShowSlimRail() {
  const sidebar = useSidebar();
  const { isNarrowWidth } = useResponsive();
  const [isFloating] = useGlobalPref('floatingSidebar');
  return !!isFloating && !sidebar.alwaysFloats && !isNarrowWidth;
}

/**
 * While the sidebar is hidden it does not vanish: a slim rail of the same
 * places stays on the left edge, so there is never a screen with nothing on
 * the side. The arrow at the top slides the full sidebar out while the
 * pointer rests on it, and a click pins it again.
 */
export function SlimRail() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const sidebar = useSidebar();
  const showRail = useShowSlimRail();
  const [, setFloatingSidebar] = useGlobalPref('floatingSidebar');
  const { sidebarItems } = useSidebarMenu();
  const itemDetails = useSidebarMenuItemDetails();
  const peekTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  if (!showRail) {
    return null;
  }

  const cancelPeek = () => {
    clearTimeout(peekTimer.current);
    peekTimer.current = undefined;
  };

  return (
    <nav
      aria-label={t('Quick sidebar')}
      className={css({
        flexShrink: 0,
        width: SLIM_RAIL_WIDTH,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        background: gw.sidebar,
        borderRight: `1px solid ${gw.line}`,
        // Beneath the floating sidebar, which opens over it
        zIndex: 1,
      })}
    >
      {/* Same logo spot as the sidebar header, and the same Switch file. */}
      <div
        style={{
          width: '100%',
          display: 'flex',
          justifyContent: 'center',
          padding: '12px 0 8px',
          borderBottom: `1px solid ${gw.line}`,
        }}
      >
        <Tooltip
          content={t('Switch file')}
          placement="right"
          style={styles.tooltip}
          triggerProps={{ delay: 500, isDisabled: isTouchDevice() }}
        >
          <Button
            variant="bare"
            aria-label={t('Switch file')}
            className={css({
              backgroundColor: 'transparent',
              '&[data-hovered], &[data-focus-visible]': {
                backgroundColor: gw.tile,
              },
            })}
            style={{ padding: 4, margin: -4, flexShrink: 0 }}
            onPress={() => void dispatch(closeBudget())}
          >
            <GuapwiseLogoTile />
          </Button>
        </Tooltip>
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 2,
          paddingTop: 4,
        }}
      >
        {sidebarItems.map(item => (
          <RailLink
            key={item.id}
            title={itemDetails[item.id].title}
            Icon={itemDetails[item.id].Icon}
            to={getSidebarMenuItemPath(item.id, true)}
          />
        ))}
        <RailLink
          title={t('All accounts')}
          Icon={SvgCreditCard}
          to="/accounts"
          isExact
        />
      </div>

      <div style={{ flex: 1 }} />

      <div
        style={{ padding: '4px 0', display: 'flex', justifyContent: 'center' }}
      >
        <Tooltip content={t('Show the sidebar')} placement="right">
          <button
            type="button"
            aria-label={t('Pin sidebar')}
            onPointerEnter={e => {
              if (e.pointerType !== 'mouse') return;
              cancelPeek();
              peekTimer.current = setTimeout(
                () => sidebar.setHidden(false),
                PEEK_DELAY_MS,
              );
            }}
            onPointerLeave={cancelPeek}
            onClick={() => {
              cancelPeek();
              setFloatingSidebar(false);
            }}
            className={css({
              display: 'grid',
              placeItems: 'center',
              width: 40,
              height: 30,
              borderRadius: 10,
              border: 0,
              background: 'transparent',
              color: gw.muted,
              cursor: 'pointer',
              '&:hover': { background: gw.tile, color: gw.text },
            })}
          >
            <SvgArrowButtonRight1 width={16} height={16} />
          </button>
        </Tooltip>
      </div>

      <div
        style={{
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 2,
          padding: '8px 0 10px',
          borderTop: `1px solid ${gw.line}`,
        }}
      >
        <Tooltip content={t('Add account')} placement="right">
          <button
            type="button"
            aria-label={t('Add account')}
            onClick={() =>
              dispatch(
                replaceModal({ modal: { name: 'add-account', options: {} } }),
              )
            }
            className={css(railButton(false))}
          >
            <SvgAdd width={14} height={14} />
          </button>
        </Tooltip>
        <RailLink title={t('Settings')} Icon={SvgCog} to="/settings" />
      </div>
    </nav>
  );
}

function railButton(isActive: boolean) {
  return {
    display: 'grid',
    placeItems: 'center',
    width: 40,
    height: 40,
    borderRadius: 12,
    border: 0,
    textDecoration: 'none',
    cursor: 'pointer',
    color: isActive ? gw.gold : gw.muted,
    background: isActive ? gw.goldSoft : 'transparent',
    boxShadow: isActive ? `inset 0 0 0 1px ${gw.goldRule}` : 'none',
    transition: 'background 160ms, color 160ms',
    '&:hover': {
      background: isActive ? gw.goldSoft : gw.tile,
      color: isActive ? gw.gold : gw.text,
    },
  } as const;
}

function RailLink({
  title,
  Icon,
  to,
  isExact = false,
}: {
  title: string;
  Icon:
    | ComponentType<SVGProps<SVGElement>>
    | ComponentType<SVGProps<SVGSVGElement>>;
  to: string;
  isExact?: boolean;
}) {
  const isActive = useMatch({ path: to, end: isExact }) !== null;
  return (
    <Tooltip content={title} placement="right">
      <NavLink
        to={to}
        end={isExact}
        aria-label={title}
        className={css(railButton(isActive))}
      >
        <Icon width={20} height={20} />
      </NavLink>
    </Tooltip>
  );
}

/**
 * How far the page moves right while the full sidebar is peeked open over the
 * rail, so the sidebar pushes the page like YNAB's does. Zero otherwise.
 */
export function useSlimRailPeekOffset() {
  const showRail = useShowSlimRail();
  const sidebar = useSidebar();
  const { width } = useResponsive();
  const [saved] = useLocalPref('sidebarWidth');
  if (!showRail || sidebar.hidden) return 0;
  const open = Math.min(width / 3, Math.max(200, saved || 270));
  return Math.max(0, open - SLIM_RAIL_WIDTH);
}
