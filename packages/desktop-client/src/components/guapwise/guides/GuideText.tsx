import type { ReactNode } from 'react';
import { Trans } from 'react-i18next';
import { Link as RouterLink } from 'react-router';

import { css } from '@emotion/css';

import { Link } from '#components/common/Link';
import { gw } from '#components/guapwise/tokens';

import type { GuideId } from './guideIds';
import { openGuide } from './guideStore';

/* The few building blocks every guide's text is made of. */

export function P({ children }: { children: ReactNode }) {
  return <p style={{ margin: 0 }}>{children}</p>;
}

export function H({ children }: { children: ReactNode }) {
  return (
    <h3
      style={{
        margin: '6px 0 -4px',
        fontSize: 14,
        fontWeight: 700,
        color: gw.text,
      }}
    >
      {children}
    </h3>
  );
}

const listClass = css({
  margin: 0,
  paddingLeft: 22,
  display: 'flex',
  flexDirection: 'column',
  gap: 7,
  '& li::marker': { color: gw.gold, fontWeight: 600 },
});

/** Things to do, in order. */
export function Steps({ children }: { children: ReactNode }) {
  return <ol className={listClass}>{children}</ol>;
}

export function Points({ children }: { children: ReactNode }) {
  return <ul className={listClass}>{children}</ul>;
}

function Box({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div
      style={{
        padding: '10px 12px',
        borderRadius: 10,
        background: gw.surfaceRaised,
        border: `1px solid ${gw.line}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
      }}
    >
      <span style={{ fontSize: 12, fontWeight: 700, color: gw.gold }}>
        {title}
      </span>
      <div>{children}</div>
    </div>
  );
}

/** A worked example with numbers. */
export function Example({ children }: { children: ReactNode }) {
  return <Box title={<Trans>For example</Trans>}>{children}</Box>;
}

/** What differs on a phone. */
export function OnPhone({ children }: { children: ReactNode }) {
  return <Box title={<Trans>On a phone</Trans>}>{children}</Box>;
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
