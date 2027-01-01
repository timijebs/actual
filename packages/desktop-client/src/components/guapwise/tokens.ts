import { css } from '@emotion/css';

/* oxlint-disable actual/no-color-literals, actual/no-raw-color-variables, actual/theme-token-roles -- GuapWise defines its own fixed dark palette here, in one place. */

/**
 * The colours that change in forecast mode: page, surfaces, lines and
 * text. Aubergine is everyday GuapWise; in a forecast the same steps turn
 * deep midnight blue, so no screen can be mistaken for the real budget.
 * Gold, green and red stay the same in both.
 */
const shifting = {
  page: ['#181020', '#0E1424'],
  sidebar: ['#110A17', '#090E1B'],
  surface: ['#221729', '#151D33'],
  surfaceRaised: ['#2C1F35', '#1C2640'],
  tile: ['#3A2A47', '#27334F'],
  tileHover: ['#46345A', '#31405F'],
  line: ['#3E2E4A', '#2A3653'],
  text: ['#F5EEF6', '#EEF2FA'],
  muted: ['#BBABC2', '#A7B2C9'],
  goldSoft: ['#3D2E1F', '#2F2D22'],
  rowHover: ['#2A1E33', '#1A2340'],
  quickCard: ['#1B1222', '#111A2D'],
  quickLine: ['#33253F', '#24304A'],
  quickTile: ['#2B1F3A', '#1C2843'],
  quickTileHover: ['#38284B', '#263552'],
  rowSelected: ['#2C1F36', '#1D2742'],
  backdrop: ['rgba(8, 4, 12, 0.6)', 'rgba(3, 6, 14, 0.6)'],
  lilac: ['#C79BFF', '#9FB4FF'],
  lilacSoft: ['rgba(199, 155, 255, 0.14)', 'rgba(159, 180, 255, 0.14)'],
  zero: ['#3E3348', '#313B52'],
  /** Words on a control that can't be used now: faint, but still readable. */
  disabled: ['#8B7C94', '#7B87A1'],
  // Scheduled transactions in registers: a violet-blue tint apart from
  // real rows, with a lilac edge
  scheduledRow: ['#2A2447', '#1B2748'],
  scheduledRowHover: ['#322B55', '#233256'],
  onZero: ['#9C8EA8', '#8D99B2'],
} as const;

type ShiftingName = keyof typeof shifting;

function cssName(name: string) {
  return '--gw-' + name.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());
}

const shiftingVars = Object.fromEntries(
  Object.keys(shifting).map(name => [name, `var(${cssName(name)})`]),
) as { [K in ShiftingName]: string };

/**
 * GuapWise "Aubergine Gold" palette. Dark only.
 * Every GuapWise screen reads its colours from here.
 */
export const gw = {
  ...shiftingVars,
  gold: '#DDB02E',
  onGold: '#2A1C00',
  goldHover: '#E8C04F',
  /** A gold button that stands out: lit from above. */
  goldLit: 'linear-gradient(180deg, #F0CB62, #D9A925)',
  goldLitHover: 'linear-gradient(180deg, #F7D87C, #E6B93A)',
  /** The gold rule under the Budget's column headings, and its glow. */
  goldRule: 'rgba(221, 176, 46, 0.55)',
  goldGlow: 'rgba(221, 176, 46, 0.25)',
  monthTint: 'rgba(0, 0, 0, 0.22)',
  monthTintSoft: 'rgba(255, 255, 255, 0.035)',
  /** Behind a gold amount: what still needs money. */
  goldTint: 'rgba(221, 176, 46, 0.14)',
  green: '#77BA21',
  greenSoft: 'rgba(119, 186, 33, 0.14)',
  onGreen: '#0E1505',
  readyBg: '#346011',
  readyButton: '#508316',
  /** The light in the corner of a green or red card, and its soft glow. */
  readyLight: '#477D1B',
  readyGlow: 'rgba(80, 131, 22, 0.28)',
  overBg: '#7A1E2B',
  overLight: '#99303F',
  overGlow: 'rgba(158, 43, 59, 0.28)',
  overButton: '#9E2B3B',
  red: '#FF6B7A',
  /** Behind a red amount: what is overspent. */
  redTint: 'rgba(255, 107, 122, 0.16)',
  onRed: '#2E0509',
  // YNAB's overspent red: white text sits on it.
  overspent: '#BF2E3B',
  white: '#FFFFFF',
  /** A sunken part of a card, whatever the card's colour. */
  sunken: 'rgba(0, 0, 0, 0.2)',
  /** The light along the upper edge of something raised. */
  edgeLight: 'rgba(255, 255, 255, 0.14)',
  edgeLightStrong: 'rgba(255, 255, 255, 0.45)',
  /** Right under something raised. */
  liftShadow: 'rgba(0, 0, 0, 0.32)',
  shadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
  font: "'Inter Variable', system-ui, sans-serif",
} as const;

/** How long the colours take to fade when forecast mode switches. */
const FORECAST_FADE = '450ms';

/**
 * The shifting colours as registered properties, so a switch fades them
 * smoothly on every screen at once.
 */
const forecastPaletteCss = [
  ...Object.entries(shifting).map(
    ([name, [everyday]]) =>
      `@property ${cssName(name)} { syntax: '<color>'; inherits: true; initial-value: ${everyday}; }`,
  ),
  `:root {\n${Object.entries(shifting)
    .map(([name, [everyday]]) => `  ${cssName(name)}: ${everyday};`)
    .join('\n')}\n  transition: ${Object.keys(shifting)
    .map(name => `${cssName(name)} ${FORECAST_FADE} ease`)
    .join(', ')};\n}`,
  `:root[data-gw-forecast] {\n${Object.entries(shifting)
    .map(([name, [, forecast]]) => `  ${cssName(name)}: ${forecast};`)
    .join('\n')}\n}`,
  // A thin gold thread along the top of every screen in a forecast
  `:root[data-gw-forecast] body::after {
  content: '';
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: linear-gradient(90deg, transparent, ${gw.gold} 30%, ${gw.goldHover} 50%, ${gw.gold} 70%, transparent);
  pointer-events: none;
  z-index: 10000;
}`,
].join('\n');

/**
 * Calm, distinct colours for chart slices and series, readable on the dark
 * aubergine page. Gold leads, as the brand colour.
 */
export const gwChart = [
  '#DDB02E', // gold
  '#77BA21', // green
  '#C79BFF', // lilac
  '#FF8A80', // coral
  '#4FC3C7', // teal
  '#F3A35C', // peach
  '#7FA7FF', // blue
  '#E58FC8', // pink
  '#B5C96A', // olive
  '#9C8FB0', // grey-lilac, for "everything else"
] as const;

/**
 * Maps Actual's own theme tokens onto the GuapWise palette, so the screens
 * GuapWise has not redesigned yet (accounts, reports, settings) match.
 */
export const guapwiseThemeCss = `${forecastPaletteCss}
* {
  scrollbar-width: none;
}
*::-webkit-scrollbar {
  display: none;
}
:where(:focus-visible) {
  outline: 2px solid ${gw.lilac};
  outline-offset: 1px;
}
:root {
  --color-accent: ${gw.gold};
  --color-accentContrast: ${gw.onGold};
  --color-accentHover: #FFE14D;
  --color-accentText: ${gw.gold};
  --color-accentBorder: ${gw.gold};
  --color-accentSubtle: ${gw.goldSoft};
  --color-accentSubtleText: ${gw.gold};
  --color-backgroundPage: ${gw.page};
  --color-background: ${gw.surface};
  --color-backgroundRaised: ${gw.surfaceRaised};
  --color-backgroundHover: ${gw.surfaceRaised};
  --color-backgroundSelected: ${gw.tile};
  --color-border: ${gw.line};
  --color-borderStrong: ${gw.tileHover};
  --color-text: ${gw.text};
  --color-textSecondary: ${gw.muted};
  --color-pageBackground: ${gw.page};
  --color-pageBackgroundTopLeft: ${gw.surface};
  --color-pageBackgroundBottomRight: ${gw.surfaceRaised};
  --color-pageText: ${gw.text};
  --color-pageTextLight: ${gw.muted};
  --color-pageTextSubdued: ${gw.muted};
  --color-pageTextLink: ${gw.lilac};
  --color-pageTextLinkLight: ${gw.lilac};
  --color-cardBackground: ${gw.surface};
  --color-cardBorder: ${gw.line};
  --color-tableBackground: ${gw.surface};
  --color-tableRowBackgroundAlternate: ${gw.surface};
  --color-tableRowBackgroundHover: ${gw.surfaceRaised};
  --color-tableText: ${gw.text};
  --color-tableTextLight: ${gw.muted};
  --color-tableTextSubdued: ${gw.muted};
  --color-tableHeaderText: ${gw.muted};
  --color-tableHeaderBackground: ${gw.surface};
  --color-tableBorder: ${gw.surfaceRaised};
  --color-noteTagBackground: ${gw.tile};
  --color-noteTagBackgroundHover: ${gw.tileHover};
  --color-noteTagText: ${gw.text};
  --color-tableRowHeaderBackground: ${gw.surfaceRaised};
  --color-tableRowHeaderText: ${gw.text};
  --color-numberPositive: ${gw.green};
  --color-numberNegative: ${gw.red};
  --color-budgetNumberNegative: ${gw.red};
  --color-budgetNumberPositive: ${gw.green};
  --color-templateNumberFunded: ${gw.green};
  --color-templateNumberUnderFunded: ${gw.gold};
  --color-toBudgetPositive: ${gw.green};
  --color-toBudgetNegative: ${gw.red};
  --color-sidebarBackground: ${gw.sidebar};
  --color-sidebarItemBackgroundHover: ${gw.surfaceRaised};
  --color-sidebarItemBackgroundSelected: ${gw.goldSoft};
  --color-sidebarItemAccentSelected: ${gw.gold};
  --color-sidebarItemText: ${gw.text};
  --color-sidebarItemTextSelected: ${gw.gold};
  --color-sidebarItemTextSubdued: ${gw.muted};
  --color-sidebarTextSubdued: ${gw.muted};
  --color-sidebarBudgetName: ${gw.text};
  --color-sidebarBorder: ${gw.line};
  --color-sidebarBrand: ${gw.gold};
  --color-sidebarTextPositive: ${gw.green};
  --color-sidebarRedesignBackground: ${gw.sidebar};
  --color-sidebarRedesignItemText: ${gw.text};
  --color-sidebarRedesignItemBackgroundHover: ${gw.surfaceRaised};
  --color-sidebarRedesignItemAccentSelected: ${gw.gold};
  --color-sidebarRedesignItemTextSelected: ${gw.gold};
  --color-sidebarRedesignItemBackgroundSelected: ${gw.goldSoft};
  --color-sidebarRedesignItemBackgroundFailed: ${gw.red};
  --color-sidebarRedesignHeaderText: ${gw.text};
  --color-sidebarRedesignTextSubdued: ${gw.muted};
  --color-sidebarRedesignTextMuted: ${gw.muted};
  --color-sidebarRedesignRightBorder: ${gw.line};
  --color-menuBackground: ${gw.surfaceRaised};
  --color-menuItemBackgroundHover: ${gw.tile};
  --color-menuItemText: ${gw.text};
  --color-menuBorder: ${gw.line};
  --color-modalBackground: ${gw.surface};
  --color-modalBorder: ${gw.line};
  --color-buttonPrimaryText: ${gw.onGold};
  --color-buttonPrimaryTextHover: ${gw.onGold};
  --color-buttonPrimaryBackground: ${gw.gold};
  --color-buttonPrimaryBackgroundHover: #FFE14D;
  --color-buttonPrimaryBorder: ${gw.gold};
  --color-buttonNormalText: ${gw.text};
  --color-buttonNormalBackground: ${gw.tile};
  --color-buttonNormalBackgroundHover: ${gw.tileHover};
  --color-buttonNormalBorder: ${gw.line};
  --color-buttonBareText: ${gw.text};
  --color-buttonBareBackgroundHover: ${gw.tile};
  --color-formInputBackground: ${gw.surfaceRaised};
  --color-formInputBorder: ${gw.line};
  --color-formInputText: ${gw.text};
  --color-formInputBorderSelected: ${gw.gold};
  --color-tooltipBackground: ${gw.surfaceRaised};
  --color-tooltipBorder: ${gw.line};
  --color-tooltipText: ${gw.text};
  --color-budgetCurrentMonth: ${gw.surface};
  --color-budgetOtherMonth: ${gw.page};
  --color-budgetHeaderCurrentMonth: ${gw.surfaceRaised};
  --color-budgetHeaderOtherMonth: ${gw.surface};
  --color-mobilePageBackground: ${gw.page};
  --color-mobileHeaderBackground: ${gw.page};
  --color-mobileNavBackground: ${gw.sidebar};
  --color-mobileNavItemSelected: ${gw.gold};
  --color-mobileNavItem: ${gw.muted};
  --color-mobileHeaderText: ${gw.text};
  --color-mobileHeaderTextHover: ${gw.tile};
  --color-buttonBareDisabledText: ${gw.disabled};
  --color-buttonMenuBorder: ${gw.line};
  --color-buttonMenuText: ${gw.text};
  --color-buttonMenuTextHover: ${gw.text};
  --color-buttonMenuSelectedText: ${gw.onGold};
  --color-buttonNormalDisabledBorder: ${gw.line};
  --color-buttonNormalDisabledText: ${gw.disabled};
  --color-buttonPrimaryDisabledBackground: ${gw.tile};
  --color-buttonPrimaryDisabledBorder: ${gw.tile};
  --color-buttonPrimaryDisabledText: ${gw.muted};
  --color-calendarBackground: ${gw.surfaceRaised};
  --color-calendarCellBackground: ${gw.surfaceRaised};
  --color-calendarItemBackground: ${gw.tile};
  --color-calendarText: ${gw.text};
  --color-calendarSelectedBackground: ${gw.gold};
  --color-calendarSelectedText: ${gw.onGold};
  --color-cardShadow: rgba(0, 0, 0, 0.35);
  --color-checkboxToggleBackground: ${gw.tile};
  --color-formInputBackgroundSelected: ${gw.tile};
  --color-formInputTextPlaceholder: ${gw.muted};
  --color-formInputTextPlaceholderSelected: ${gw.text};
  --color-formInputTextReadOnlySelection: ${gw.tile};
  --color-menuAutoCompleteBackground: ${gw.surfaceRaised};
  --color-menuAutoCompleteBackgroundHover: ${gw.tile};
  --color-menuAutoCompleteText: ${gw.text};
  --color-menuAutoCompleteTextHover: ${gw.text};
  --color-menuAutoCompleteItemText: ${gw.text};
  --color-menuAutoCompleteItemTextHover: ${gw.text};
  --color-menuAutoCompleteTextHeader: ${gw.lilac};
  --color-pageBackgroundLineMid: ${gw.surfaceRaised};
  --color-pageBackgroundLineBottom: ${gw.tile};
  --color-pillBackground: ${gw.tile};
  --color-pillBackgroundLight: ${gw.surfaceRaised};
  --color-pillBorder: ${gw.line};
  --color-reportsInnerLabel: ${gw.tile};
  --color-sidebarTextMuted: ${gw.muted};
  --color-tableTextInactive: ${gw.muted};
  --color-textTertiary: ${gw.muted};
  --color-success: ${gw.green};
  --color-noticeBackground: ${gw.readyBg};
  --color-noticeBackgroundLight: ${gw.readyBg};
  --color-noticeBorder: ${gw.green};
  --color-noticeText: ${gw.white};
  --color-noticeTextLight: ${gw.white};
  --color-noticeTextDark: ${gw.white};
  --color-noticeTextMenu: ${gw.green};
  --color-buttonMenuSelectedBackground: ${gw.gold};
  --color-buttonMenuSelectedBackgroundHover: ${gw.goldHover};
  --color-buttonMenuSelectedBorder: ${gw.gold};
  --color-buttonMenuSelectedTextHover: ${gw.onGold};
  --color-checkboxToggleDisabled: ${gw.zero};
}
/* Menus (right-click, More, ...) as soft GuapWise pop-ups. */
[data-placement]:has(> [role="menu"]) {
  border: 1px solid ${gw.line};
  border-radius: 12px !important;
  box-shadow: ${gw.shadow};
  overflow: hidden;
}
[role="menu"] {
  padding: 4px;
  background: ${gw.surfaceRaised};
}
[role="menu"] > button {
  padding: 8px 12px !important;
  border-radius: 8px !important;
  font-size: 13px;
}
`;

/**
 * Barely-there scroll bars for the Plan table, the side panes and long
 * pop-ups: a few pixels wide, with no track. Their room is always kept, so
 * nothing shifts when one appears.
 */
export const scrollAreaClass = css({
  // Areas still scroll with the wheel, trackpad or touch; the bars
  // themselves are hidden everywhere in GuapWise.
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
});

/** The notices above the budget, one at a time: the first one that shows. */
export const noticesClass = css({
  flexShrink: 0,
  '&:empty': { display: 'none' },
  // The notices set their own display on themselves
  '& > *:not(:first-child)': { display: 'none !important' },
});

/** The Plan's right-hand pane keeps one width, whatever it shows. */
export const SIDE_PANE_WIDTH = 380;

/** The Budget's filter line, with each month's name in two-month view. */
export const PLAN_TAB_ROW_HEIGHT = 40;

/**
 * Privacy mode's blurred copy sits on the right edge like the amount or hint
 * it hides, instead of starting from the left and spilling over.
 */
export const rightAlignedPrivacy = {
  justifyContent: 'flex-end',
  ' > div:first-child': { justifyContent: 'flex-end' },
  ' > div:nth-child(2)': { alignItems: 'flex-end', whiteSpace: 'nowrap' },
} satisfies Record<string, unknown>;
