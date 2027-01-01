import type { ReactNode } from 'react';

import type * as AppGuideText from '#components/guapwise/guides/GuideText';

/*
 * The building blocks of a guide, for the public website: plain HTML without
 * colours or sizes (home-page/guides/guides.css has those). website.test.tsx
 * puts them in the place of the app's own.
 *
 * In the app a guide only says what holds for the device in hand. A page can't
 * know, so it says both, marked, and the reader switches between them.
 */

type Children = { children: ReactNode };

export const P: typeof AppGuideText.P = ({ children }) => <p>{children}</p>;

export const More: typeof AppGuideText.More = ({ title, children }) => (
  <details>
    <summary>{title}</summary>
    <div>{children}</div>
  </details>
);

export const Steps: typeof AppGuideText.Steps = ({ from = 1, children }) => (
  <ol start={from === 1 ? undefined : from}>{children}</ol>
);

export const Points: typeof AppGuideText.Points = ({ children }) => (
  <ul>{children}</ul>
);

export const Example: typeof AppGuideText.Example = ({ children }) => (
  <p className="example">{children}</p>
);

export const OnComputer = ({ children }: Children) => (
  <div data-for="laptop">{children}</div>
);

export const OnPhone = ({ children }: Children) => (
  <div data-for="phone">{children}</div>
);

export const InNigeria = ({ children }: Children) => (
  <div className="in-nigeria">{children}</div>
);

// Signing in to share a budget waits for the shared server. Once that runs,
// swap these two and run the tests with -u.
export const WithSync: (props: Children) => null = () => null;
export const WithoutSync = ({ children }: Children) => children;

export const OutLink: typeof AppGuideText.OutLink = ({ to, children }) => (
  // oxlint-disable-next-line actual/no-anchor-tag -- plain HTML for the website
  <a href={to}>{children}</a>
);

export const GuideLink: typeof AppGuideText.GuideLink = ({ to, children }) => (
  // oxlint-disable-next-line actual/no-anchor-tag -- plain HTML for the website
  <a href={`../${to}/`}>{children}</a>
);
