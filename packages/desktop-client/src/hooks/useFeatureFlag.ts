import type { FeatureFlag } from '@actual-app/core/types/prefs';

import { useSyncedPref } from './useSyncedPref';

const DEFAULT_FEATURE_FLAG_STATE: Record<FeatureFlag, boolean> = {
  // GuapWise: the grouped-accounts sidebar is the default.
  newSidebarUI: true,
  // GuapWise: off, because GuapWise has its own targets and Quick fill. These
  // two add a second set of menus and shortcuts that overwrite what is assigned.
  goalTemplatesEnabled: false,
  goalTemplatesUIEnabled: false,
  actionTemplating: false,
  formulaMode: false,
  // GuapWise: amounts show the budget's currency symbol, like YNAB.
  currency: true,
  balanceForecastReport: false,
  customThemes: false,
  budgetAnalysisReport: false,
  sankeyReport: false,
  mobileCalculator: false,
  monteCarloReport: false,
  nativeAppFeatures: false,
};

export function useFeatureFlag(name: FeatureFlag): boolean {
  const [value] = useSyncedPref(`flags.${name}`);

  return value === undefined
    ? DEFAULT_FEATURE_FLAG_STATE[name] || false
    : String(value) === 'true';
}
