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
        // GuapWise: floating, it is the rail grown wider, so it fills the
        // same full height instead of hovering as an inset card.
        top: sidebarShouldFloat ? 0 : 8,
        // If not floating, the -50 takes into account the transform below
        bottom: sidebarShouldFloat ? 0 : -50,
        zIndex: 1001,
        borderRadius: 0,
        overflow: 'hidden',
        boxShadow:
          !sidebarShouldFloat || sidebar.hidden
            ? 'none'
            : // oxlint-disable-next-line actual/no-color-literals
              '6px 0 18px -4px rgba(0,0,0,0.45)',
        transform: `translateY(${!sidebarShouldFloat ? -8 : 0}px)`,
        // GuapWise: opening widens the slim rail: the sidebar starts as wide
        // as the rail, and its right edge (the rail's line) travels out.
        maxWidth: sidebarShouldFloat && sidebar.hidden ? 64 : 480,
        borderRight: `1px solid ${gw.line}`,
        opacity: sidebarShouldFloat && sidebar.hidden ? 0 : 1,
        pointerEvents: sidebarShouldFloat && sidebar.hidden ? 'none' : 'auto',
        transition:
          'max-width .3s cubic-bezier(.4,0,.2,1), opacity .25s ease, box-shadow .3s, border-radius .5s, bottom .5s',
      }}
    >
      {newSidebarUIEnabled ? <SidebarRedesign /> : <Sidebar />}
    </View>
  );
}
