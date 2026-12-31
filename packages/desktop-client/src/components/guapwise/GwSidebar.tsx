import { useEffect, useRef, useState } from 'react';
import type {
  ComponentType,
  CSSProperties,
  ReactNode,
  PointerEvent as ReactPointerEvent,
  SVGProps,
} from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useTranslation } from 'react-i18next';
import { NavLink, useMatch } from 'react-router';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { styles } from '@actual-app/components/styles';
import { Tooltip } from '@actual-app/components/tooltip';
import { css } from '@emotion/css';

import { closeBudget } from '#budgetfiles/budgetfilesSlice';
import { GuapwiseLogoTile } from '#components/guapwise/GuapwiseLogo';
import { gw } from '#components/guapwise/tokens';
import { AccountsSection } from '#components/sidebar/redesign/AccountsSection';
import { SidebarBudgetName } from '#components/sidebar/redesign/SidebarBudgetName';
import { SyncStatusLine } from '#components/sidebar/redesign/SyncStatusLine';
import { getSidebarMenuItemPath } from '#components/sidebar/sidebarMenu';
import { useSidebar } from '#components/sidebar/SidebarProvider';
import { useSidebarMenuItemDetails } from '#components/sidebar/useSidebarMenuItemDetails';
import { useFeatureFlag } from '#hooks/useFeatureFlag';
import { useGlobalPref } from '#hooks/useGlobalPref';
import { useLocalPref } from '#hooks/useLocalPref';
import { useSidebarMenu } from '#hooks/useSidebarMenu';
import { replaceModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import { isTouchDevice } from '#util/isTouchDevice';

import { setBarPopup, useBarPopup } from './barStore';
import {
  LineAccount,
  LineAddAccount,
  LineGuides,
  LinePlus,
  LineSettings,
} from './lineIcons';
import { PhoneIcon } from './phone/icons';
import { QuickAddPopover } from './QuickAddPopover';

/** Width of the collapsed bar: one column of icons. */
export const RAIL_WIDTH = 64;
const DEFAULT_WIDTH = 270;
const MIN_WIDTH = 200;

/** How long the pointer rests on the arrow before the bar widens. */
const PEEK_DELAY_MS = 200;
/** How long the pointer may stray outside before a peeked bar closes. */
const PEEK_CLOSE_MS = 350;

/** The bar's right edge moving out (and back), like a drawer. */
const WIDEN = '220ms cubic-bezier(0.2, 0, 0, 1)';

/**
 * True where the one-bar sidebar shows. Phones have a layout of their own,
 * and a very small desktop window keeps the old floating sidebar with the
 * menu button in the page header.
 */
export function useShowGwSidebar() {
  const sidebar = useSidebar();
  const { isNarrowWidth } = useResponsive();
  const newSidebarUI = useFeatureFlag('newSidebarUI');
  return newSidebarUI && !sidebar.alwaysFloats && !isNarrowWidth;
}

/**
 * The sidebar as one bar. Collapsed, it is a slim column of icons; opened,
 * the same bar widens to the right: the icons stay where they are, their
 * names fade in beside them and the accounts list appears below. The bar
 * sits in the page layout, so widening pushes the page aside, also while it
 * is only peeked open by resting the pointer on the arrow.
 */
export function GwSidebar() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const sidebar = useSidebar();
  const show = useShowGwSidebar();
  const { width: windowWidth } = useResponsive();
  const [floatingSidebar, setFloatingSidebar] =
    useGlobalPref('floatingSidebar');
  const [savedWidth, setSavedWidth] = useLocalPref('sidebarWidth');
  const { sidebarItems } = useSidebarMenu();
  const itemDetails = useSidebarMenuItemDetails();
  const [isEditingName, setIsEditingName] = useState(false);
  const [dragWidth, setDragWidth] = useState<number | null>(null);

  const barRef = useRef<HTMLElement>(null);
  const peekTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  // After a click on the arrow the pointer is still on it; it has to leave
  // and come back before resting on it peeks again.
  const canPeek = useRef(true);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  // The saved setting takes about a second to come back, so a click shows
  // its result at once and the setting catches up behind it.
  const [clickedPinned, setClickedPinned] = useState<boolean | null>(null);
  if (clickedPinned !== null && clickedPinned === !floatingSidebar) {
    setClickedPinned(null);
  }
  const isPinned = clickedPinned ?? !floatingSidebar;
  const isPeeked = !isPinned && !sidebar.hidden;
  const isOpen = isPinned || isPeeked;
  const { setHidden } = sidebar;

  const maxWidth = Math.max(MIN_WIDTH, Math.round(windowWidth / 3));
  const openWidth =
    dragWidth ??
    Math.min(maxWidth, Math.max(MIN_WIDTH, savedWidth || DEFAULT_WIDTH));

  // A peeked bar also closes on a click anywhere else.
  useEffect(() => {
    if (!isPeeked) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        barRef.current?.contains(event.target)
      ) {
        return;
      }
      setHidden(true);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [isPeeked, setHidden]);

  useEffect(
    () => () => {
      clearTimeout(peekTimer.current);
      clearTimeout(closeTimer.current);
    },
    [],
  );

  if (!show) {
    return null;
  }

  const cancelPeek = () => {
    clearTimeout(peekTimer.current);
    peekTimer.current = undefined;
  };
  const cancelClose = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = undefined;
  };

  const onToggle = () => {
    cancelPeek();
    cancelClose();
    canPeek.current = false;
    setClickedPinned(!isPinned);
    setFloatingSidebar(isPinned);
    setHidden(true);
  };

  const onResizeStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = openWidth;
    let latest = startWidth;
    const onMove = (event: PointerEvent) => {
      latest = Math.min(
        maxWidth,
        Math.max(MIN_WIDTH, startWidth + event.clientX - startX),
      );
      setDragWidth(latest);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setSavedWidth(latest);
      setDragWidth(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <nav
      ref={barRef}
      aria-label={t('Sidebar')}
      className="gw-sidebar"
      data-open={isOpen}
      onMouseEnter={cancelClose}
      onMouseLeave={() => {
        if (!isPeeked) return;
        cancelClose();
        closeTimer.current = setTimeout(() => setHidden(true), PEEK_CLOSE_MS);
      }}
      style={{
        position: 'relative',
        flexShrink: 0,
        width: isOpen ? openWidth : RAIL_WIDTH,
        transition: dragWidth === null ? `width ${WIDEN}` : 'none',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        background: gw.sidebar,
        color: gw.text,
        paddingTop: 'env(safe-area-inset-top)',
        userSelect: 'none',
        zIndex: 1,
      }}
    >
      {/* The arrow: rest on it to peek, click to keep open or to collapse. */}
      <div style={{ display: 'flex', padding: '10px 12px 2px', flexShrink: 0 }}>
        <Tooltip
          content={
            isPinned ? t('Collapse the sidebar') : t('Keep the sidebar open')
          }
          placement="right"
        >
          <button
            type="button"
            aria-label={isPinned ? t('Unpin sidebar') : t('Pin sidebar')}
            aria-expanded={isOpen}
            onPointerEnter={e => {
              if (e.pointerType !== 'mouse' || isOpen || !canPeek.current) {
                return;
              }
              cancelPeek();
              peekTimer.current = setTimeout(
                () => setHidden(false),
                PEEK_DELAY_MS,
              );
            }}
            onPointerLeave={() => {
              canPeek.current = true;
              cancelPeek();
            }}
            onClick={onToggle}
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
            {isPinned ? (
              <PhoneIcon name="collapse" size={18} />
            ) : (
              <PhoneIcon name="expand" size={18} />
            )}
          </button>
        </Tooltip>
      </div>

      {/* Logo (Switch file) in the icon column, the file's name beside it. */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '4px 12px 0 11px',
          flexShrink: 0,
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
            data-guide="switch-file"
            className={css({
              backgroundColor: 'transparent',
              '&[data-hovered], &[data-focus-visible]': {
                backgroundColor: gw.tile,
              },
            })}
            style={{ padding: 4, flexShrink: 0 }}
            onPress={() => void dispatch(closeBudget())}
          >
            <GuapwiseLogoTile />
          </Button>
        </Tooltip>
        <Fade isOpen={isOpen} style={{ flex: 1, position: 'relative' }}>
          <SidebarBudgetName
            isEditing={isEditingName}
            onEditingChange={setIsEditingName}
          />
          <div style={{ visibility: isEditingName ? 'hidden' : undefined }}>
            <SyncStatusLine />
          </div>
        </Fade>
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          paddingTop: 12,
          flexShrink: 0,
        }}
      >
        <QuickAddButton isOpen={isOpen} />
        {sidebarItems.map(item => (
          <BarLink
            key={item.id}
            isOpen={isOpen}
            title={itemDetails[item.id].title}
            Icon={itemDetails[item.id].Icon}
            to={getSidebarMenuItemPath(item.id, true)}
          />
        ))}
        <BarLink
          isOpen={isOpen}
          title={t('All accounts')}
          Icon={LineAccount}
          to="/accounts"
          // Closed, this icon stands for every account
          isExact={isOpen}
        />
      </div>

      {/* The accounts keep their full width and are uncovered as it widens. */}
      <div
        aria-hidden={!isOpen}
        inert={!isOpen}
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          width: openWidth,
          opacity: isOpen ? 1 : 0,
          visibility: isOpen ? 'visible' : 'hidden',
          transition: isOpen
            ? 'opacity 180ms 60ms, visibility 0s'
            : 'opacity 120ms, visibility 0s 220ms',
        }}
      >
        <AccountsSection />
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          padding: '8px 0 10px',
          flexShrink: 0,
        }}
      >
        <BarButton
          isOpen={isOpen}
          title={t('Add account')}
          guide="add-account"
          Icon={LineAddAccount}
          onClick={() =>
            dispatch(
              replaceModal({ modal: { name: 'add-account', options: {} } }),
            )
          }
        />
        <BarLink
          isOpen={isOpen}
          title={t('Guides')}
          Icon={LineGuides}
          to="/guides"
        />
        <BarLink
          isOpen={isOpen}
          title={t('Settings')}
          Icon={LineSettings}
          to="/settings"
        />
      </div>

      {isPinned && (
        <div
          aria-hidden
          onPointerDown={onResizeStart}
          className={css({
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            width: 6,
            cursor: 'col-resize',
            '&:hover': { background: gw.line },
          })}
        />
      )}
    </nav>
  );
}

/** The gold +: adds a payment from any screen. Q opens it too. */
function QuickAddButton({ isOpen }: { isOpen: boolean }) {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const isShown = useBarPopup() === 'quick-add';
  const accountId = useMatch('/accounts/:id')?.params.id;
  const title = t('Add a payment');

  useHotkeys('q', () => setBarPopup('quick-add'), {
    scopes: ['app'],
    preventDefault: true,
  });

  return (
    <>
      <Tooltip
        content={t('Add a payment (Q)')}
        placement="right"
        triggerProps={{ isDisabled: isOpen || isShown }}
      >
        <button
          ref={triggerRef}
          type="button"
          data-guide="quick-add"
          aria-label={title}
          aria-haspopup="dialog"
          aria-expanded={isShown}
          onClick={() => setBarPopup('quick-add')}
          className={css({
            display: 'flex',
            alignItems: 'center',
            width: 'calc(100% - 24px)',
            height: 40,
            margin: '0 12px 8px',
            padding: 0,
            border: 0,
            borderRadius: 14,
            background: gw.gold,
            color: gw.onGold,
            font: 'inherit',
            fontSize: 15,
            fontWeight: 700,
            textAlign: 'left',
            cursor: 'pointer',
            '&:hover': { background: gw.goldHover },
          })}
        >
          <RowContent isOpen={isOpen} title={title} Icon={LinePlus} />
        </button>
      </Tooltip>
      <QuickAddPopover
        triggerRef={triggerRef}
        isOpen={isShown}
        onOpenChange={next => setBarPopup(next ? 'quick-add' : null)}
        accountId={UUID.test(accountId ?? '') ? accountId : undefined}
      />
    </>
  );
}

/** An account's own screen, not a list such as "All accounts". */
const UUID = /^[0-9a-f]{8}-/;

type IconType =
  | ComponentType<SVGProps<SVGElement>>
  | ComponentType<SVGProps<SVGSVGElement>>;

/** A row's name: it fades in as the bar widens, and never wraps. */
function Fade({
  isOpen,
  style,
  children,
}: {
  isOpen: boolean;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div
      aria-hidden={!isOpen}
      inert={!isOpen}
      style={{
        minWidth: 0,
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        opacity: isOpen ? 1 : 0,
        transition: isOpen ? 'opacity 180ms 60ms' : 'opacity 100ms',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/**
 * One row: a 40 px tile for the icon (the whole row while collapsed), and
 * the highlight stretches with the bar so it reads as the same row.
 */
function rowClass(isActive: boolean) {
  return css({
    display: 'flex',
    alignItems: 'center',
    height: 40,
    margin: '0 12px',
    borderRadius: 12,
    border: 0,
    padding: 0,
    textAlign: 'left',
    font: 'inherit',
    fontSize: 15,
    fontWeight: 600,
    textDecoration: 'none',
    cursor: 'pointer',
    color: isActive ? gw.gold : gw.muted,
    background: isActive ? gw.goldSoft : 'transparent',
    transition: 'background 160ms, color 160ms',
    '&:hover': {
      background: isActive ? gw.goldSoft : gw.tile,
      color: isActive ? gw.gold : gw.text,
    },
  });
}

function RowContent({
  isOpen,
  title,
  Icon,
  iconSize = 20,
}: {
  isOpen: boolean;
  title: string;
  Icon: IconType;
  iconSize?: number;
}) {
  return (
    <>
      <span
        style={{
          width: 40,
          flexShrink: 0,
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <Icon width={iconSize} height={iconSize} />
      </span>
      <Fade isOpen={isOpen} style={{ flex: 1, paddingRight: 10 }}>
        {title}
      </Fade>
    </>
  );
}

function BarLink({
  isOpen,
  title,
  Icon,
  to,
  isExact = false,
}: {
  isOpen: boolean;
  title: string;
  Icon: IconType;
  to: string;
  isExact?: boolean;
}) {
  const isActive = useMatch({ path: to, end: isExact }) !== null;
  return (
    <Tooltip
      content={title}
      placement="right"
      triggerProps={{ isDisabled: isOpen }}
    >
      <NavLink
        to={to}
        end={isExact}
        aria-label={title}
        className={rowClass(isActive)}
      >
        <RowContent isOpen={isOpen} title={title} Icon={Icon} />
      </NavLink>
    </Tooltip>
  );
}

function BarButton({
  isOpen,
  title,
  Icon,
  iconSize,
  guide,
  onClick,
}: {
  isOpen: boolean;
  title: string;
  Icon: IconType;
  iconSize?: number;
  /** The name "Show me" points at it by. */
  guide?: string;
  onClick: () => void;
}) {
  return (
    <Tooltip
      content={title}
      placement="right"
      triggerProps={{ isDisabled: isOpen }}
    >
      <button
        type="button"
        data-guide={guide}
        aria-label={title}
        onClick={onClick}
        className={rowClass(false)}
      >
        <RowContent
          isOpen={isOpen}
          title={title}
          Icon={Icon}
          iconSize={iconSize}
        />
      </button>
    </Tooltip>
  );
}
