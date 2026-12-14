import React, { useEffect, useRef } from 'react';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { View } from '@actual-app/components/view';
import { useDebounceCallback } from 'usehooks-ts';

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
        // GuapWise: a hidden sidebar is the slim rail; opening grows out of
        // the rail's width instead of sliding in from the screen edge.
        clipPath:
          sidebarShouldFloat && sidebar.hidden
            ? 'inset(0 calc(100% - 64px) 0 0)'
            : 'inset(0 0 0 0)',
        opacity: sidebarShouldFloat && sidebar.hidden ? 0 : 1,
        pointerEvents: sidebarShouldFloat && sidebar.hidden ? 'none' : 'auto',
        transition:
          'clip-path .35s ease, opacity .25s, box-shadow .5s, border-radius .5s, bottom .5s',
      }}
    >
      {newSidebarUIEnabled ? <SidebarRedesign /> : <Sidebar />}
    </View>
  );
}
