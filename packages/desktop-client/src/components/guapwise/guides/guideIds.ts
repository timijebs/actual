/**
 * Every guide, in reading order. The ids are used in addresses
 * (`/guides/<id>`) and in the saved list of guides already read, so an id
 * never changes once it is out.
 */
export const GUIDE_LEVELS = [
  {
    id: 'basics',
    guides: [
      'what-a-budget-is',
      'money-by-purpose',
      'four-kinds',
      'cost-kinds',
      'accounts',
    ],
  },
  {
    id: 'method',
    guides: [
      'money-with-a-purpose',
      'only-real-money',
      'categories',
      'overspending',
      'changing-the-plan',
      'buffer-days',
      'money-for-later',
    ],
  },
  {
    id: 'setup',
    guides: [
      'first-account',
      'bring-transactions',
      'import-file',
      'sort-transactions',
      'first-budget',
      'scheduled-bills',
      'reconcile',
      'weekly-five',
    ],
  },
  {
    id: 'features',
    guides: [
      'targets',
      'pause-target',
      'moving-money',
      'months-ahead',
      'transfers',
      'credit-cards',
      'splitting',
      'rules',
      'payees',
      'find-payments',
      'usual-accounts',
      'pay-in-n',
      'refunds',
      'loans',
      'currencies',
      'investments',
      'forecast',
      'insights',
      'privacy-phone',
      'laptop-and-phone',
      'own-server',
      'bank-link-ends',
    ],
  },
  {
    id: 'switching',
    guides: ['switching', 'fixing-mistakes', 'backups', 'connect-ai'],
  },
] as const;

export type GuideLevelId = (typeof GUIDE_LEVELS)[number]['id'];
export type GuideId = (typeof GUIDE_LEVELS)[number]['guides'][number];

export const GUIDE_IDS: readonly GuideId[] = GUIDE_LEVELS.flatMap(level => [
  ...level.guides,
]);

export function isGuideId(value: unknown): value is GuideId {
  return GUIDE_IDS.some(id => id === value);
}

/** The guide after this one, or null after the last. */
export function nextGuide(id: GuideId): GuideId | null {
  return GUIDE_IDS[GUIDE_IDS.indexOf(id) + 1] ?? null;
}
