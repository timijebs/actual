import { describe, expect, it } from 'vitest';

import { formatsFor, starterSetup } from './starterSetup';

describe('formats of a new budget', () => {
  it.each([
    ['en-US', 'MM/dd/yyyy', 'comma-dot'],
    ['en-GB', 'dd/MM/yyyy', 'comma-dot'],
    ['fr-FR', 'dd/MM/yyyy', 'space-comma'],
    ['de-DE', 'dd.MM.yyyy', 'dot-comma'],
    ['de-CH', 'dd.MM.yyyy', 'apostrophe-dot'],
    ['nl-NL', 'dd-MM-yyyy', 'dot-comma'],
    ['sv-SE', 'yyyy-MM-dd', 'space-comma'],
    ['en-IN', 'dd/MM/yyyy', 'comma-dot-in'],
    ['en-NG', 'dd/MM/yyyy', 'comma-dot'],
    ['ar-EG', 'dd/MM/yyyy', undefined],
  ])('%s writes %s', (locale, dateFormat, numberFormat) => {
    const formats = formatsFor(locale);
    expect(formats.dateFormat).toBe(dateFormat);
    if (numberFormat) {
      expect(formats.numberFormat).toBe(numberFormat);
    }
  });

  it('leaves the defaults for a locale nobody knows', () => {
    expect(formatsFor('not a locale')).toEqual({});
  });
});

describe('starter categories', () => {
  it('starts with the 10 to 15 the guides advise, each with an emoji', () => {
    const names = starterSetup('en-US').groups.flatMap(
      group => group.categories,
    );
    expect(names.length).toBeGreaterThanOrEqual(10);
    expect(names.length).toBeLessThanOrEqual(15);
    for (const name of names) {
      expect(name).toMatch(/^\p{Extended_Pictographic}/u);
    }
  });
});
