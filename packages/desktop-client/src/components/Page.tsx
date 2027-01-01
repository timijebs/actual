import React, { createContext, useContext, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { SwipeableHandlers } from 'react-swipeable';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { PhoneUndo } from './guapwise/phone/PhoneUndo';
import { HelpMenu } from './HelpMenu';

const HEADER_HEIGHT = 60;

type PageHeaderProps = {
  title: ReactNode;
  style?: CSSProperties;
};

export const pageTitleStyle = {
  fontSize: 24,
  fontWeight: 700,
  letterSpacing: '-0.02em',
} satisfies CSSProperties;

export function PageHeader({ title, style }: PageHeaderProps) {
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'flex-start',
        alignItems: 'center',
        minHeight: 36,
        marginLeft: 24,
        ...style,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          ...pageTitleStyle,
        }}
      >
        {typeof title === 'string' ? <Text>{title}</Text> : title}
      </View>
    </View>
  );
}

type MobilePageHeaderProps = {
  title: ReactNode;
  style?: CSSProperties;
  leftContent?: ReactNode;
  rightContent?: ReactNode;
  /** What a swipe along the whole header does. */
  swipe?: SwipeableHandlers;
};

export function MobilePageHeader({
  title,
  style,
  leftContent,
  rightContent,
  swipe,
}: MobilePageHeaderProps) {
  // GuapWise: the main screens open with a big title on the left; a screen
  // you can go back from has its button there and the title in the middle.
  const hasLeft = leftContent != null && leftContent !== false;
  return (
    <View
      {...swipe}
      style={{
        // Sideways belongs to the swipe
        touchAction: swipe ? 'pan-y' : undefined,
        alignItems: 'center',
        flexDirection: 'row',
        flexShrink: 0,
        gap: 8,
        // Extend under the status bar / notch (non-zero when the app runs
        // from the home screen, where it covers the whole screen).
        height: `calc(${HEADER_HEIGHT}px + env(safe-area-inset-top))`,
        padding: 'env(safe-area-inset-top) 12px 0 16px',
        color: theme.mobileHeaderText,
        backgroundColor: theme.mobileHeaderBackground,
        // Big enough for a thumb
        '& button': { minWidth: 44, minHeight: 44 },
        '& button[data-pressed]': {
          // oxlint-disable-next-line actual/theme-token-roles
          backgroundColor: theme.mobileHeaderTextHover,
        },
        ...style,
      }}
    >
      {hasLeft && (
        <View
          style={{
            flex: '1 0 88px',
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          {leftContent}
        </View>
      )}
      <h1
        style={{
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          minWidth: 0,
          margin: 0,
          padding: 0,
          ...(hasLeft
            ? {
                flex: '0 1 auto',
                justifyContent: 'center',
                textAlign: 'center',
                fontSize: 17,
                fontWeight: 600,
              }
            : {
                flex: 1,
                fontSize: 28,
                fontWeight: 700,
                letterSpacing: '-0.02em',
              }),
        }}
      >
        {title}
      </h1>
      <View
        style={{
          flex: hasLeft ? '1 0 88px' : '0 0 auto',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'flex-end',
        }}
      >
        {/* First, so that nothing else moves when it comes and goes */}
        <PhoneUndo hasRedo={!hasLeft} />
        {rightContent}
        {/* GuapWise: help is on every phone screen, as on the desktop */}
        <HelpMenu />
      </View>
    </View>
  );
}

// On mobile the page header element stays mounted while navigating between
// pages so its background doesn't flash while the next page renders. Pages
// render their header into a single persistent `<MobilePageHeaderSlot />`
// (rendered by the app shell) through a portal. Without a provider (e.g. in
// tests or storybook) the header is rendered inline instead.
const MobilePageHeaderSlotContext = createContext<HTMLElement | null>(null);
const MobilePageHeaderSlotRefContext = createContext<
  ((element: HTMLElement | null) => void) | null
>(null);

export function MobilePageHeaderProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return (
    <MobilePageHeaderSlotRefContext.Provider value={setSlot}>
      <MobilePageHeaderSlotContext.Provider value={slot}>
        {children}
      </MobilePageHeaderSlotContext.Provider>
    </MobilePageHeaderSlotRefContext.Provider>
  );
}

/** A phone header for a screen that isn't built on `<Page>`. */
export function MobileHeaderInSlot({ title }: { title: string }) {
  const { isNarrowWidth } = useResponsive();
  const slot = useContext(MobilePageHeaderSlotContext);
  if (!isNarrowWidth || !slot) {
    return null;
  }
  return createPortal(<MobilePageHeader title={title} />, slot);
}

type MobilePageHeaderSlotProps = {
  style?: CSSProperties;
};

export function MobilePageHeaderSlot({ style }: MobilePageHeaderSlotProps) {
  const slotRef = useContext(MobilePageHeaderSlotRefContext);
  return (
    <View
      ref={slotRef ?? undefined}
      style={{
        flexShrink: 0,
        minHeight: `calc(${HEADER_HEIGHT}px + env(safe-area-inset-top))`,
        backgroundColor: theme.mobileHeaderBackground,
        position: 'sticky',
        ...style,
      }}
    />
  );
}

type PageProps = {
  header: ReactNode;
  style?: CSSProperties;
  padding?: number;
  children: ReactNode;
  footer?: ReactNode;
};

export function Page({ header, style, padding, children, footer }: PageProps) {
  const { isNarrowWidth } = useResponsive();
  const mobileHeaderSlot = useContext(MobilePageHeaderSlotContext);
  const childrenPadding = padding != null ? padding : isNarrowWidth ? 10 : 24;

  const headerToRender =
    typeof header === 'string' ? (
      isNarrowWidth ? (
        <MobilePageHeader title={header} />
      ) : (
        <PageHeader title={header} />
      )
    ) : (
      header
    );

  const main = (
    <View
      role="main"
      style={{
        flex: 1,
        overflowY: isNarrowWidth ? 'auto' : undefined,
        padding: `0 ${childrenPadding}px`,
      }}
    >
      {children}
    </View>
  );

  if (isNarrowWidth) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: theme.mobilePageBackground,
          ...style,
        }}
      >
        {mobileHeaderSlot
          ? createPortal(headerToRender, mobileHeaderSlot)
          : headerToRender}
        {main}
        {footer}
      </View>
    );
  }

  return (
    <View
      style={{
        ...styles.page,
        flex: 1,
        backgroundColor: theme.pageBackground,
        ...style,
      }}
    >
      {headerToRender}
      {main}
      {footer}
    </View>
  );
}
