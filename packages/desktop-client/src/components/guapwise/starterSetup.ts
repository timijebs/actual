import type { StarterSetup } from '@actual-app/core/server/budgetfiles/guapwise-starter';
import type { GwCountry } from '@actual-app/core/shared/guapwise-country';
import { t } from 'i18next';

import { countryDetails, currentCountry } from './country';

/**
 * What a new budget opens with: the twelve categories the guides use as their
 * example, and dates and amounts written the way this browser writes them.
 */
export function starterSetup(
  locale: string = navigator.language,
  country: GwCountry | null = currentCountry(),
): StarterSetup {
  if (country === 'NG') {
    return nigerianSetup();
  }
  return {
    groups: [
      {
        name: t('Bills'),
        categories: [
          t('🏠 Rent'),
          t('💡 Utilities'),
          t('📱 Phone and internet'),
          t('🔒 Insurance'),
        ],
      },
      {
        name: t('Everyday'),
        categories: [
          t('🛒 Groceries'),
          t('🚌 Transport'),
          t('🍽️ Eating out'),
          t('🎈 Personal'),
        ],
      },
      {
        name: t('Later'),
        categories: [
          t('☔ Emergency fund'),
          t('🌴 Holiday'),
          t('🎁 Gifts'),
          t('🔧 Car and repairs'),
        ],
      },
    ],
    prefs: formatsFor(locale),
  };
}

/** The same start in Nigeria: naira, and what a month costs there. */
function nigerianSetup(): StarterSetup {
  const { locale, currency } = countryDetails('NG');
  return {
    groups: [
      {
        name: t('Bills'),
        categories: [
          t('🏠 Rent'),
          t('💡 Light and fuel'),
          t('📱 Airtime and data'),
          t('🏦 Bank charges'),
        ],
      },
      {
        name: t('Everyday'),
        categories: [
          t('🛒 Foodstuff'),
          t('🚌 Transport'),
          t('🍛 Eating out'),
          t('🎈 Personal'),
        ],
      },
      {
        name: t('Family and friends'),
        categories: [
          t('👪 Family support'),
          t('🙏 Giving'),
          t('🎊 Parties and aso ebi'),
        ],
      },
      {
        name: t('Later'),
        categories: [t('☔ Emergency fund'), t('🤝 Ajo'), t('🔧 Repairs')],
      },
    ],
    prefs: {
      ...formatsFor(locale),
      defaultCurrencyCode: currency,
      currencySymbolPosition: 'before',
    },
  };
}

/** How the demo writes dates and amounts: the country's way, if it has one. */
export function demoFormats(country: GwCountry | null = currentCountry()) {
  return formatsFor(
    country ? countryDetails(country).locale : navigator.language,
  );
}

/** The nearest of the formats in Settings. Left out: the app's own default. */
export function formatsFor(locale: string): StarterSetup['prefs'] {
  try {
    return {
      dateFormat: dateFormatFor(locale),
      numberFormat: numberFormatFor(locale),
      firstDayOfWeekIdx: firstDayFor(locale),
    };
  } catch {
    // A browser with a locale it doesn't know itself
    return {};
  }
}

const DATE_FORMATS = [
  'MM/dd/yyyy',
  'dd/MM/yyyy',
  'yyyy-MM-dd',
  'MM.dd.yyyy',
  'dd.MM.yyyy',
  'dd-MM-yyyy',
];

function dateFormatFor(locale: string) {
  const parts = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    calendar: 'gregory',
    numberingSystem: 'latn',
  }).formatToParts(new Date(2026, 11, 30));
  const names: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {
    year: 'yyyy',
    month: 'MM',
    day: 'dd',
  };
  const order = parts.flatMap(part => names[part.type] ?? []);
  if (order[0] === 'yyyy') {
    return 'yyyy-MM-dd';
  }
  const separator = parts.find(part => part.type === 'literal')?.value.trim();
  const format = order.join(separator);
  return DATE_FORMATS.includes(format) ? format : order.join('/');
}

function numberFormatFor(locale: string) {
  const parts = new Intl.NumberFormat(locale, {
    numberingSystem: 'latn',
    minimumFractionDigits: 2,
  }).formatToParts(12345678.9);
  const group = parts.find(part => part.type === 'group')?.value ?? '';
  const decimal = parts.find(part => part.type === 'decimal')?.value;
  if (decimal === ',') {
    return group === '.' ? 'dot-comma' : 'space-comma';
  }
  if (group === "'" || group === "'") {
    return 'apostrophe-dot';
  }
  const first = parts.find(part => part.type === 'integer')?.value;
  return first === '1' ? 'comma-dot-in' : 'comma-dot';
}

/** Sunday is 0. Not every browser knows; then the default stays. */
export function firstDayFor(locale: string) {
  let info: unknown;
  try {
    info = new Intl.Locale(locale);
  } catch {
    return undefined;
  }
  if (typeof info !== 'object' || info === null) {
    return undefined;
  }
  const week: unknown =
    'getWeekInfo' in info && typeof info.getWeekInfo === 'function'
      ? info.getWeekInfo()
      : 'weekInfo' in info
        ? info.weekInfo
        : undefined;
  return typeof week === 'object' &&
    week !== null &&
    'firstDay' in week &&
    typeof week.firstDay === 'number'
    ? String(week.firstDay % 7)
    : undefined;
}
