export type FeatureFlag =
  | 'newSidebarUI'
  | 'goalTemplatesEnabled'
  | 'goalTemplatesUIEnabled'
  | 'actionTemplating'
  | 'formulaMode'
  | 'currency'
  | 'balanceForecastReport'
  | 'customThemes'
  | 'budgetAnalysisReport'
  | 'sankeyReport'
  | 'mobileCalculator'
  | 'monteCarloReport'
  | 'nativeAppFeatures';

/**
 * Cross-device preferences. These sync across devices when they are changed.
 */
export type SyncedPrefs = Partial<
  Record<
    | 'budgetType'
    | 'upcomingScheduledTransactionLength'
    | 'firstDayOfWeekIdx'
    | 'dateFormat'
    | 'numberFormat'
    | 'hideFraction'
    | 'isPrivacyEnabled'
    | 'currencySymbolPosition'
    | 'currencySpaceBetweenAmountAndSymbol'
    | 'defaultCurrencyCode'
    | `show-account-${string}-net-worth-chart`
    | `side-nav.show-balance-history-${string}`
    // @deprecated: superseded by `transaction-table-columns-${string}`; only
    // read as a fallback for budgets that never used the column manager
    | `show-balances-${string}`
    | `show-extra-balances-${string}`
    // @deprecated: superseded by `transaction-table-columns-${string}`; only
    // read as a fallback for budgets that never used the column manager
    | `hide-cleared-${string}`
    | `hide-reconciled-${string}`
    | 'transaction-table-columns'
    | `transaction-table-columns-${string}`
    | `show-group-${string}`
    | 'sidebar-menu-items'
    | 'sidebar-start-page'
    | 'sync-transfer-date'
    // Number of minutes between automatic bank syncs. '0' (or unset) disables
    // automatic syncing.
    | 'bank-sync-interval'
    // TODO: pull from src/components/modals/ImportTransactions.js
    | `parse-date-${string}-${'csv' | 'qif'}`
    | `import-reimport-deleted-${string}`
    | `csv-mappings-${string}`
    | `csv-delimiter-${string}`
    | `csv-skip-start-lines-${string}`
    | `csv-skip-end-lines-${string}`
    | `csv-in-out-mode-${string}`
    | `csv-out-value-${string}`
    | `csv-has-header-${string}`
    | `custom-sync-mappings-${string}`
    | `sync-import-pending-${string}`
    | `sync-reimport-deleted-${string}`
    | `sync-import-notes-${string}`
    | `sync-import-transactions-${string}`
    | `sync-update-dates-${string}`
    | `ofx-fallback-missing-payee-${string}`
    | `ofx-swap-payee-memo-${string}`
    | `qif-swap-payee-memo-${string}`
    | `camt-swap-payee-memo-${string}`
    | `flip-amount-${string}-${'csv' | 'qif'}`
    | `flags.${FeatureFlag}`
    | `learn-categories`
    | `show-hidden-tags`
    // GuapWise: comma-separated ids of categories whose target is snoozed
    // for that month (key suffix is the month, e.g. 2026-12).
    | `guapwise-snoozed-${string}`
    // GuapWise: what the check after a YNAB import found (JSON); cleared
    // when the card on the Budget screen is dismissed.
    | 'guapwise-import-check'
    // GuapWise: 'true' once the "bring over from my old budget" card was
    // used or put away.
    | 'guapwise-carry-over-done'
    | `guapwise-loan-${string}`
    | `guapwise-account-type-${string}`
    | `guapwise-target-${string}`
    // GuapWise: when a linked account's bank link stops working, plus how to
    // reconnect it (JSON), keyed by account id.
    | `guapwise-bank-link-${string}`
    // GuapWise: a linked bank's own logo (a small data URL), one per bank.
    | `guapwise-bank-logo-${string}`
    // GuapWise: a Pay in N plan (JSON), keyed by its schedule id.
    | `guapwise-payinn-${string}`
    // GuapWise: what a screen does with the sidebar when it opens
    // ('pinned' | 'hidden' | 'keep'), keyed by screen.
    | `guapwise-sidebar-${string}`
    // GuapWise: a category's usual accounts (JSON list of account ids):
    // where it is paid from, or where its money is kept.
    | `guapwise-category-accounts-${string}`
    // GuapWise: the currency an account holds, when not the budget's
    // (JSON { code, rate }), keyed by account id.
    | `guapwise-account-currency-${string}`
    // GuapWise: saved exchange rates against the budget's currency (JSON),
    // keyed by currency code.
    | `guapwise-fx-${string}`
    // GuapWise: what a tracking account holds (JSON: shares, coins, cash),
    // keyed by account id; '' = the balance is kept by hand.
    | `guapwise-holdings-${string}`
    // GuapWise: the last prices fetched for those holdings (JSON).
    | 'guapwise-prices'
    // GuapWise: where prices come from, when not the server's default: the
    // user's own price-provider key (JSON). Kept out of Undo.
    | 'guapwise-price-source'
    // GuapWise: how far someone is in the guided first month (JSON), and
    // the guides they opened (JSON list). Kept out of Undo.
    | 'guapwise-guide-first-month'
    | 'guapwise-guide-read'
    // GuapWise: payees the user said are not the same shop (JSON list of
    // payee ids), one entry for each time they said so.
    | `guapwise-different-payees-${string}`
    // GuapWise: 'true' when a register hides its Market change rows.
    | `guapwise-hide-market-${string}`,
    string
  >
>;

/**
 * Preferences that are stored in the `metadata.json` file along with the
 * core database.
 */
export type MetadataPrefs = Partial<{
  budgetName: string;
  id: string;
  lastUploaded: string;
  cloudFileId: string;
  groupId: string;
  encryptKeyId: string;
  lastSyncedTimestamp: string;
  resetClock: boolean;
  lastScheduleRun: string;
  userId: string; // TODO: delete this (unused)
}>;

/**
 * Local preferences applicable to a single device. Stored in local storage.
 */
export type LocalPrefs = Partial<{
  'ui.showClosedAccounts': boolean;
  'sidebar.accountsOpenState': Record<string, boolean>;
  'expand-splits': boolean;
  'budget.collapsed': string[];
  'budget.summaryCollapsed': boolean;
  'budget.showHiddenCategories': boolean;
  'budget.startMonth': string;
  'flags.updateNotificationShownForVersion': string;
  'schedules.showCompleted': boolean;
  reportsViewLegend: boolean;
  reportsViewSummary: boolean;
  reportsViewLabel: boolean;
  sidebarWidth: number;
  'mobile.showSpentColumn': boolean;
  'mobile.bankSyncProvidersCollapsed': boolean;
  /**
   * Timestamp (epoch ms) of the last automatic bank sync attempted by this
   * device. Tracked locally so a failing account can't cause repeated
   * back-to-back sync attempts.
   */
  'bankSync.lastAutomaticRun': number;
  /**
   * GuapWise: until when (epoch ms) this device keeps the "reconnect your
   * bank" banner hidden after the user chose to hide it for a day.
   */
  'guapwise.bankBannerHiddenUntil': number;
  /**
   * GuapWise: a bank link started on this device and not finished yet, so
   * it can be picked up again ("Finish linking LCL").
   */
  'guapwise.pendingBankLink': {
    state: string;
    authUrl: string;
    bank: { name: string; country: string };
    upgradingAccountId: string | null;
    startedAt: number;
  };
}>;

export type Theme = 'light' | 'dark' | 'auto' | 'midnight' | string;
export type DarkTheme = 'dark' | 'midnight';

// GlobalPrefs are the parsed global-store.json values
export type GlobalPrefs = Partial<{
  floatingSidebar: boolean;
  maxMonths: number;
  categoryExpandedState: number;
  keyId?: string;
  language: string;
  theme: Theme;
  preferredDarkTheme: DarkTheme;
  plugins: boolean;
  pluginThemes: Record<
    string,
    {
      id: string;
      displayName: string;
      description?: string;
      baseTheme?: 'light' | 'dark' | 'midnight';
      colors: Record<string, string>;
    }
  >; // Complete plugin theme metadata
  installedCustomLightTheme?: string; // JSON of InstalledTheme for light custom theme (also used as single custom theme in non-auto mode)
  installedCustomDarkTheme?: string; // JSON of InstalledTheme for auto-mode dark custom theme
  customCssOverride?: string; // User-pasted CSS override applied on top of any theme. Empty string or undefined means no override.
  documentDir: string; // Electron only
  serverSelfSignedCert: string; // Electron only
  syncServerConfig?: {
    // Electron only
    autoStart?: boolean;
    port?: number;
  };
  notifyWhenUpdateIsAvailable: boolean;
  lastSeenNewsDate: string; // YYYY-MM-DD of the newest news entry the user has seen on this device
  showNewsFeed: boolean; // Whether in-app notifications (bell, Notifications page, release toast) are shown.
}>;

// GlobalPrefsJson represents what's saved in the global-store.json file
export type GlobalPrefsJson = Partial<{
  'user-id'?: string;
  'user-key'?: string;
  'encrypt-keys'?: string;
  lastBudget?: string;
  readOnly?: string;
  'server-url'?: string;
  'did-bootstrap'?: boolean;
  /** GuapWise: the server is the one everybody shares. */
  'is-shared-server'?: boolean;
  'user-token'?: string;
  'floating-sidebar'?: string; // "true" or "false"
  'max-months'?: string; // e.g. "2" or "3"
  'category-expanded-state'?: string; // "0" or "1" or "2"
  'document-dir'?: GlobalPrefs['documentDir'];
  'encrypt-key'?: string;
  language?: GlobalPrefs['language'];
  theme?: GlobalPrefs['theme'];
  'preferred-dark-theme'?: GlobalPrefs['preferredDarkTheme'];
  'installed-custom-theme'?: GlobalPrefs['installedCustomLightTheme'];
  'installed-custom-dark-theme'?: GlobalPrefs['installedCustomDarkTheme'];
  'custom-css-override'?: GlobalPrefs['customCssOverride'];
  plugins?: string; // "true" or "false"
  'plugin-theme'?: string; // JSON string of complete plugin theme (current selected plugin theme)
  'server-self-signed-cert'?: GlobalPrefs['serverSelfSignedCert'];
  syncServerConfig?: GlobalPrefs['syncServerConfig'];
  notifyWhenUpdateIsAvailable?: GlobalPrefs['notifyWhenUpdateIsAvailable'];
  lastSeenNewsDate?: GlobalPrefs['lastSeenNewsDate'];
  showNewsFeed?: GlobalPrefs['showNewsFeed'];
  // GuapWise: unfinished forecasts, a JSON map of budget id to forecast
  'guapwise-forecast-drafts'?: string;
}>;

export type AuthMethods = 'password' | 'openid';

export type ServerPrefs = Partial<{
  'flags.plugins': 'true' | 'false';
}>;
