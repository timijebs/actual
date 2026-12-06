import { css } from '@emotion/css';

/* oxlint-disable actual/no-color-literals, actual/no-raw-color-variables, actual/theme-token-roles -- GuapWise defines its own fixed dark palette here, in one place. */

/**
 * GuapWise "Aubergine Gold" palette. Dark only.
 * Every GuapWise screen reads its colours from here.
 */
export const gw = {
  page: '#181020',
  sidebar: '#110A17',
  surface: '#221729',
  surfaceRaised: '#2C1F35',
  tile: '#3A2A47',
  tileHover: '#46345A',
  line: '#3E2E4A',
  text: '#F5EEF6',
  muted: '#BBABC2',
  gold: '#DDB02E',
  onGold: '#2A1C00',
  goldSoft: '#3D2E1F',
  goldHover: '#E8C04F',
  rowHover: '#2A1E33',
  // Quick fill's card: a deeper plum, with lilac tiles.
  quickCard: '#1B1222',
  quickLine: '#33253F',
  quickTile: '#2B1F3A',
  quickTileHover: '#38284B',
  rowSelected: '#2C1F36',
  /** The gold rule under the Budget's column headings, and its glow. */
  goldRule: 'rgba(221, 176, 46, 0.55)',
  goldGlow: 'rgba(221, 176, 46, 0.25)',
  /** Dims the page behind a dialog. */
  backdrop: 'rgba(8, 4, 12, 0.6)',
  monthTint: 'rgba(0, 0, 0, 0.22)',
  monthTintSoft: 'rgba(255, 255, 255, 0.035)',
  lilac: '#C79BFF',
  lilacSoft: 'rgba(199, 155, 255, 0.14)',
  green: '#77BA21',
  greenSoft: 'rgba(119, 186, 33, 0.14)',
  onGreen: '#0E1505',
  readyBg: '#346011',
  readyButton: '#508316',
  overBg: '#7A1E2B',
  overButton: '#9E2B3B',
  red: '#FF6B7A',
  onRed: '#2E0509',
  // YNAB's overspent red: white text sits on it.
  overspent: '#BF2E3B',
  zero: '#3E3348',
  // Empty pills are quiet: grey on grey, like YNAB.
  onZero: '#9C8EA8',
  white: '#FFFFFF',
  shadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
  font: "'Inter Variable', system-ui, sans-serif",
} as const;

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
export const guapwiseThemeCss = `* {
  scrollbar-width: none;
}
*::-webkit-scrollbar {
  display: none;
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
  --color-tableHeaderBackground: ${gw.surfaceRaised};
  --color-tableBorder: ${gw.line};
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
  --color-mobileHeaderBackground: ${gw.sidebar};
  --color-mobileNavBackground: ${gw.sidebar};
  --color-mobileNavItemSelected: ${gw.gold};
  --color-buttonBareDisabledText: ${gw.zero};
  --color-buttonMenuBorder: ${gw.line};
  --color-buttonMenuText: ${gw.text};
  --color-buttonMenuTextHover: ${gw.text};
  --color-buttonMenuSelectedText: ${gw.onGold};
  --color-buttonNormalDisabledBorder: ${gw.line};
  --color-buttonNormalDisabledText: ${gw.zero};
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

/** The Plan's right-hand pane keeps one width, whatever it shows. */
export const SIDE_PANE_WIDTH = 380;

/**
 * The Plan's filter line, where each month's tab sticks up. The side pane
 * starts below it, level with the table's cards.
 */
export const PLAN_TAB_ROW_HEIGHT = 44;

/**
 * Privacy mode's blurred copy sits on the right edge like the amount or hint
 * it hides, instead of starting from the left and spilling over.
 */
export const rightAlignedPrivacy = {
  justifyContent: 'flex-end',
  ' > div:first-child': { justifyContent: 'flex-end' },
  ' > div:nth-child(2)': { alignItems: 'flex-end', whiteSpace: 'nowrap' },
} satisfies Record<string, unknown>;
