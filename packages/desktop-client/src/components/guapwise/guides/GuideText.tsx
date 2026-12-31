import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import { Link as RouterLink } from 'react-router';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import type { GwCountry } from '@actual-app/core/shared/guapwise-country';
import { css } from '@emotion/css';

import { Link } from '#components/common/Link';
import { PhoneIcon } from '#components/guapwise/phone/icons';
import { useHasSharedSync } from '#components/guapwise/sync/sharedServer';
import { gw } from '#components/guapwise/tokens';

import type { GuideId } from './guideIds';
import { openGuide } from './guideStore';

/* The few building blocks every guide's text is made of. */

export function P({ children }: { children: ReactNode }) {
  return <p style={{ margin: 0 }}>{children}</p>;
}

const moreClass = css({
  borderRadius: 14,
  background: gw.surfaceRaised,
  '& > summary': {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: '11px 14px',
    borderRadius: 14,
    fontWeight: 600,
    fontSize: 14,
    cursor: 'pointer',
    listStyle: 'none',
    '&::-webkit-details-marker': { display: 'none' },
    '& svg': { color: gw.muted, transition: 'transform 150ms' },
    '&:hover svg': { color: gw.gold },
  },
  '&[open] > summary svg': { transform: 'rotate(180deg)' },
});

/**
 * Something only some people want to know, behind its question. A guide shows
 * the few lines everyone needs; the rest opens with a press.
 */
export function More({
  title,
  children,
}: {
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className={moreClass}>
      <summary>
        <span>{title}</span>
        <PhoneIcon name="down" size={16} weight={2.4} />
      </summary>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          padding: '0 14px 13px',
          color: gw.muted,
        }}
      >
        {children}
      </div>
    </details>
  );
}

const listStyle = {
  margin: 0,
  padding: 0,
  display: 'flex',
  flexDirection: 'column',
  listStyle: 'none',
} as const;

const stepsClass = css({
  ...listStyle,
  gap: 10,
  '& > li': {
    position: 'relative',
    minHeight: 26,
    paddingTop: 2,
    paddingLeft: 38,
    boxSizing: 'border-box',
    counterIncrement: 'step',
  },
  '& > li::before': {
    content: 'counter(step)',
    position: 'absolute',
    top: 0,
    left: 0,
    display: 'grid',
    placeItems: 'center',
    width: 26,
    height: 26,
    borderRadius: 999,
    background: gw.goldSoft,
    color: gw.gold,
    fontSize: 13,
    fontWeight: 700,
  },
});

/** Things to do, in order. `from` carries on from the steps above it. */
export function Steps({
  from = 1,
  children,
}: {
  from?: number;
  children: ReactNode;
}) {
  return (
    <ol
      start={from}
      className={stepsClass}
      style={{ counterReset: `step ${from - 1}` }}
    >
      {children}
    </ol>
  );
}

const pointsClass = css({
  ...listStyle,
  gap: 7,
  '& > li': { position: 'relative', paddingLeft: 18 },
  '& > li::before': {
    content: '""',
    position: 'absolute',
    top: '0.62em',
    left: 3,
    width: 6,
    height: 6,
    borderRadius: 999,
    background: gw.gold,
  },
});

export function Points({ children }: { children: ReactNode }) {
  return <ul className={pointsClass}>{children}</ul>;
}

/** A worked example with numbers. */
export function Example({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        padding: '2px 0 2px 14px',
        borderLeft: `3px solid ${gw.goldRule}`,
        color: gw.muted,
      }}
    >
      {children}
    </div>
  );
}

/* A guide only says what holds for the device it is read on. */

export function OnComputer({ children }: { children: ReactNode }) {
  const { isNarrowWidth } = useResponsive();
  return isNarrowWidth ? null : children;
}

export function OnPhone({ children }: { children: ReactNode }) {
  const { isNarrowWidth } = useResponsive();
  return isNarrowWidth ? children : null;
}

/** The country the open budget belongs to, going by its currency. */
export const GuideCountry = createContext<GwCountry | null>(null);

/** Something that only holds in Nigeria. */
export function InNigeria({ children }: { children: ReactNode }) {
  return useContext(GuideCountry) === 'NG' ? children : null;
}

/** For the tests: whether laptop and phone can share a budget. */
export const GuideSync = createContext<boolean | null>(null);

function useGuideSync() {
  const hasSharedSync = useHasSharedSync();
  return useContext(GuideSync) ?? hasSharedSync;
}

/** Holds where signing in with an email gives one budget on every device. */
export function WithSync({ children }: { children: ReactNode }) {
  return useGuideSync() ? children : null;
}

export function WithoutSync({ children }: { children: ReactNode }) {
  return useGuideSync() ? null : children;
}

const linkClass = css({
  color: gw.lilac,
  textDecoration: 'none',
  '&:hover': { textDecoration: 'underline' },
});

/** A link to a page outside the app, in a new tab. */
export function OutLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link variant="external" to={to} className={linkClass}>
      {children}
    </Link>
  );
}

/** A link from one guide to another. */
export function GuideLink({
  to,
  children,
}: {
  to: GuideId;
  children?: ReactNode;
}) {
  return (
    <RouterLink
      to={`/guides/${to}`}
      className={linkClass}
      onClick={event => {
        // A plain click opens it right here, over the screen you are on
        if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
          event.preventDefault();
          openGuide(to);
        }
      }}
    >
      {children}
    </RouterLink>
  );
}
