import type { ReactNode } from 'react';

const SHAPES = {
  filter: <path d="M4 7h16M7 12h10M10 17h4" />,
  budget: (
    <>
      <rect x="3" y="4" width="18" height="6" rx="2" />
      <rect x="3" y="14" width="11" height="6" rx="2" />
      <path d="M18 17h3" />
    </>
  ),
  accounts: (
    <>
      <path d="M3 10l9-6 9 6" />
      <path d="M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18" />
    </>
  ),
  home: <path d="M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  insights: <path d="M4 19V10M10 19V5M16 19v-6M21 19H3" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1.4" />
      <circle cx="12" cy="12" r="1.4" />
      <circle cx="19" cy="12" r="1.4" />
    </>
  ),
  down: <path d="M6 9l6 6 6-6" />,
  up: <path d="M6 15l6-6 6 6" />,
  collapse: <path d="M18 6l-6 6 6 6M11 6l-6 6 6 6" />,
  expand: <path d="M6 6l6 6-6 6M13 6l6 6-6 6" />,
  left: <path d="M15 5l-7 7 7 7" />,
  right: <path d="M9 5l7 7-7 7" />,
  undo: <path d="M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3" />,
  redo: <path d="M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3" />,
  bolt: <path d="M13 3L5 14h6l-1 7 8-11h-6z" />,
  move: <path d="M4 8h14l-4-4M20 16H6l4 4" />,
  target: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  list: <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="M20 20l-4.5-4.5" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="3" />
      <path d="M4 10h16M9 3v4M15 3v4" />
    </>
  ),
  shop: <path d="M4 9l2-5h12l2 5M5 9v11h14V9M4 9h16" />,
  card: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="3" />
      <path d="M3 11h18" />
    </>
  ),
  addCard: (
    <>
      <path d="M21 11V9a3 3 0 00-3-3H6a3 3 0 00-3 3v7a3 3 0 003 3h7" />
      <path d="M3 11h18M19 15v6M16 18h6" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2M12 17h.01" />
    </>
  ),
  cloud: (
    <path d="M7 18a4 4 0 01-.5-7.97A6 6 0 0118 9.5 4.3 4.3 0 0117.5 18z" />
  ),
  cloudOff: (
    <path d="M7 18a4 4 0 01-.5-7.97A6 6 0 0118 9.5 4.3 4.3 0 0117.5 18zM4 4l16 16" />
  ),
  eyeOff: (
    <>
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      <path d="M4 4l16 16" />
    </>
  ),
  cash: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="3" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  book: <path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  chat: (
    <path d="M7 5h10a3 3 0 013 3v6a3 3 0 01-3 3h-5l-4 3.5V17H7a3 3 0 01-3-3V8a3 3 0 013-3z" />
  ),
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  sliders: (
    <>
      <path d="M4 8h9M19 8h1M4 16h1M11 16h9" />
      <circle cx="16" cy="8" r="2.4" />
      <circle cx="8" cy="16" r="2.4" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  erase: <path d="M20 6H9l-6 6 6 6h11zM12 10l4 4M16 10l-4 4" />,
  check: <path d="M5 12l5 5 9-10" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4l3 2" />
    </>
  ),
  swap: <path d="M7 4v16l-4-4M17 20V4l4 4" />,
  income: <path d="M12 4v13M6 11l6 6 6-6M5 21h14" />,
  split: <path d="M12 21v-7M12 14L6 8V4M12 14l6-6V4" />,
  pencil: <path d="M4 20l1-5L16 4l4 4L9 19z" />,
  repeat: (
    <path d="M4 11a7 7 0 0112-4l3 3M20 13a7 7 0 01-12 4l-3-3M19 5v5h-5M5 19v-5h5" />
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2.5" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </>
  ),
  tag: (
    <>
      <path d="M4 5v7l8 8 8-8-8-8H5a1 1 0 00-1 1z" />
      <path d="M8.5 8.5h.01" />
    </>
  ),
  share: (
    <path d="M12 15V3M8 7l4-4 4 4M8 10H6a1 1 0 00-1 1v9a1 1 0 001 1h12a1 1 0 001-1v-9a1 1 0 00-1-1h-2" />
  ),
  dots: (
    <>
      <circle cx="12" cy="5" r="1.4" />
      <circle cx="12" cy="12" r="1.4" />
      <circle cx="12" cy="19" r="1.4" />
    </>
  ),
  addBox: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </>
  ),
  /** Safari's page menu: lines of text, the last one shorter. */
  pageMenu: <path d="M4 7h16M4 12h16M4 17h10" />,
  menuBar: <path d="M4 5h16v14H4zM4 9h16M7 7h2" />,
  note: <path d="M5 4h14v11l-5 5H5zM14 20v-5h5" />,
} satisfies Record<string, ReactNode>;

export type PhoneIconName = keyof typeof SHAPES;

/** GuapWise's own line icons for the phone, in the colour of their text. */
export function PhoneIcon({
  name,
  size = 22,
  weight = 2,
}: {
  name: PhoneIconName;
  size?: number;
  weight?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ display: 'block', flexShrink: 0 }}
    >
      {SHAPES[name]}
    </svg>
  );
}
