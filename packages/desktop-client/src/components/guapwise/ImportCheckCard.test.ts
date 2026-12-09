import { describe, expect, it } from 'vitest';

import { parseImportCheck } from './ImportCheckCard';

const valid = {
  version: 1,
  accounts: { total: 1, matching: 1, differing: [] },
  categoryMonths: { total: 1, matching: 1, differing: [] },
  unassigned: { total: 1, matching: 1, differing: [], matchesFrom: null },
};

describe('parseImportCheck', () => {
  it('reads a stored check', () => {
    expect(parseImportCheck(JSON.stringify(valid))).toEqual(valid);
  });

  it('shows no card when nothing is stored or it was dismissed', () => {
    expect(parseImportCheck(undefined)).toBeNull();
    expect(parseImportCheck('')).toBeNull();
  });

  it('ignores damaged or newer data', () => {
    expect(parseImportCheck('{not json')).toBeNull();
    expect(parseImportCheck('null')).toBeNull();
    expect(
      parseImportCheck(JSON.stringify({ ...valid, version: 2 })),
    ).toBeNull();
    expect(
      parseImportCheck(JSON.stringify({ version: 1, accounts: {} })),
    ).toBeNull();
  });
});
