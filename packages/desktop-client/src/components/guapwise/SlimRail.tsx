import type { ComponentType, SVGProps } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, useMatch } from 'react-router';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { SvgCreditCard } from '@actual-app/components/icons/v1';
import { SvgArrowButtonRight1 } from '@actual-app/components/icons/v2';
import { Tooltip } from '@actual-app/components/tooltip';
import { css } from '@emotion/css';

import { GuapwiseLogoTile } from '#components/guapwise/GuapwiseLogo';
import { gw } from '#components/guapwise/tokens';
import { getSidebarMenuItemPath } from '#components/sidebar/sidebarMenu';
import { useSidebar } from '#components/sidebar/SidebarProvider';
import { useSidebarMenuItemDetails } from '#components/sidebar/useSidebarMenuItemDetails';
import { useGlobalPref } from '#hooks/useGlobalPref';
import { useSidebarMenu } from '#hooks/useSidebarMenu';

export const SLIM_RAIL_WIDTH = 64;

/**
 * While the sidebar is hidden it does not vanish: a slim rail of icons stays
 * on the left edge, so the main places are always one click away. The arrow
 * at the bottom pins the full sidebar again.
 */
export function SlimRail() {
  const { t } = useTranslation();
  const sidebar = useSidebar();
  const { isNarrowWidth } = useResponsive();
  const [isFloating, setFloatingSidebar] = useGlobalPref('floatingSidebar');
  const { sidebarItems } = useSidebarMenu();
  const itemDetails = useSidebarMenuItemDetails();

  // The rail stands in for a hidden sidebar; narrow screens have a phone
  // layout of their own
  if (!isFloating || sidebar.alwaysFloats || isNarrowWidth) {
    return null;
  }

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
        gap: 6,
        padding: '14px 0 12px',
        background: gw.sidebar,
        borderRight: `1px solid ${gw.line}`,
        // Beneath the floating sidebar, which opens over it
        zIndex: 1,
      })}
    >
      <div style={{ marginBottom: 10 }}>
        <NavLink to="/budget" aria-label={t('Budget')}>
          <GuapwiseLogoTile />
        </NavLink>
      </div>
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
      <div style={{ flex: 1 }} />
      <Tooltip content={t('Show the sidebar')} placement="right">
        <button
          type="button"
          aria-label={t('Pin sidebar')}
          onClick={() => setFloatingSidebar(false)}
          className={css({
            display: 'grid',
            placeItems: 'center',
            width: 40,
            height: 40,
            borderRadius: 12,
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
    </nav>
  );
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
        className={css({
          display: 'grid',
          placeItems: 'center',
          width: 40,
          height: 40,
          borderRadius: 12,
          textDecoration: 'none',
          color: isActive ? gw.gold : gw.muted,
          background: isActive ? gw.goldSoft : 'transparent',
          boxShadow: isActive ? `inset 0 0 0 1px ${gw.goldRule}` : 'none',
          transition: 'background 160ms, color 160ms',
          '&:hover': {
            background: isActive ? gw.goldSoft : gw.tile,
            color: isActive ? gw.gold : gw.text,
          },
        })}
      >
        <Icon width={20} height={20} />
      </NavLink>
    </Tooltip>
  );
}
