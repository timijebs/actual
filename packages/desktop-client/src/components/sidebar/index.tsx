import React, { useEffect, useRef } from 'react';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { View } from '@actual-app/components/view';
import { useDebounceCallback } from 'usehooks-ts';

import { gw } from '#components/guapwise/tokens';
import { useFeatureFlag } from '#hooks/useFeatureFlag';
import { useGlobalPref } from '#hooks/useGlobalPref';

import { isSidebarPeekBlocked } from './peekGuard';
import { SidebarRedesign } from './redesign/SidebarRedesign';
import { Sidebar } from './Sidebar';
import { useSidebar } from './SidebarProvider';

export function FloatableSidebar() {
  const [floatingSidebar] = useGlobalPref('floatingSidebar');
  const newSidebarUIEnabled = useFeatureFlag('newSidebarUI');

  const sidebar = useSidebar();
  const { isNarrowWidth } = useResponsive();

  const sidebarShouldFloat = floatingSidebar || sidebar.alwaysFloats;
  const debouncedHideSidebar = useDebounceCallback(
    () => sidebar.setHidden(true),
    350,
  );

  // GuapWise: an open floating sidebar also closes on a click anywhere
  // else, not only when the pointer leaves it.
  const sidebarRef = useRef<HTMLDivElement>(null);
  const { hidden, setHidden } = sidebar;
  useEffect(() => {
    if (!sidebarShouldFloat || hidden) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (sidebarRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('.sidebar-menu-toggle')) {
        return;
      }
      setHidden(true);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [sidebarShouldFloat, hidden, setHidden]);

  return isNarrowWidth ? null : (
    <View
      ref={sidebarRef}
      onMouseOver={
        sidebarShouldFloat
          ? e => {
              if (isSidebarPeekBlocked()) return;
              debouncedHideSidebar.cancel();
              e.stopPropagation();
              sidebar.setHidden(false);
            }
          : undefined
      }
      onMouseLeave={
        sidebarShouldFloat ? () => debouncedHideSidebar() : undefined
      }
      style={{
        position: sidebarShouldFloat ? 'absolute' : undefined,
        top: 8,
        // If not floating, the -50 takes into account the transform below
        bottom: sidebarShouldFloat ? 8 : -50,
        zIndex: 1001,
        borderRadius: sidebarShouldFloat ? '0 6px 6px 0' : 0,
        overflow: 'hidden',
        boxShadow:
          !sidebarShouldFloat || sidebar.hidden
            ? 'none'
            : // oxlint-disable-next-line actual/no-color-literals
              '0 15px 30px 0 rgba(0,0,0,0.25), 0 3px 15px 0 rgba(0,0,0,.5)',
        transform: `translateY(${!sidebarShouldFloat ? -8 : 0}px)`,
        // GuapWise: opening widens the slim rail: the sidebar starts as wide
        // as the rail, and its right edge (the rail's line) travels out.
        maxWidth: sidebarShouldFloat && sidebar.hidden ? 64 : 480,
        borderRight: `1px solid ${gw.line}`,
        opacity: sidebarShouldFloat && sidebar.hidden ? 0 : 1,
        pointerEvents: sidebarShouldFloat && sidebar.hidden ? 'none' : 'auto',
        transition: `max-width .15s ease-out, opacity 0s ${
          sidebarShouldFloat && sidebar.hidden ? '.15s' : '0s'
        }, box-shadow .5s, border-radius .5s, bottom .5s`,
      }}
    >
      {newSidebarUIEnabled ? <SidebarRedesign /> : <Sidebar />}
    </View>
  );
}
