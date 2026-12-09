import { describe, expect, it } from 'vitest';

import {
  accountIdFromBankLinkKey,
  bankLinkDaysLeft,
  bankLinkPrefKey,
  bankLinkState,
  buildBankLink,
  findLinkedAccountId,
  isBankLinkPrefKey,
  matchReconnectedAccounts,
  parseBankLink,
  serializeBankLink,
} from './guapwise-bank-link';
import type { BankLinkInfo } from './guapwise-bank-link';

const NOW = new Date('2026-12-09T12:00:00.000Z');

function linkWith(overrides: Partial<BankLinkInfo> = {}): BankLinkInfo {
  return {
    validUntil: '2027-03-09T12:00:00.000Z',
    institution: 'LCL',
    country: 'FR',
    iban: 'FR7612345',
    hash: 'hash-1',
    linkedAt: '2026-12-09T12:00:00.000Z',
    ...overrides,
  };
}

describe('pref keys', () => {
  it('round-trips an account id', () => {
    const key = bankLinkPrefKey('abc-123');
    expect(isBankLinkPrefKey(key)).toBe(true);
    expect(accountIdFromBankLinkKey(key)).toBe('abc-123');
    expect(isBankLinkPrefKey('guapwise-target-abc')).toBe(false);
  });
});

describe('parseBankLink / serializeBankLink', () => {
  it('reads back what it wrote', () => {
    const link = linkWith();
    expect(parseBankLink(serializeBankLink(link))).toEqual(link);
  });

  it('gives null for nothing, junk or a missing end date', () => {
    expect(parseBankLink(undefined)).toBeNull();
    expect(parseBankLink('')).toBeNull();
    expect(parseBankLink('not json')).toBeNull();
    expect(parseBankLink('{"iban":"x"}')).toBeNull();
    expect(parseBankLink('{"validUntil":"soon"}')).toBeNull();
  });
});

describe('buildBankLink', () => {
  it('keeps the end date the bank reported', () => {
    const link = buildBankLink(
      {
        account_id: 'uid',
        valid_until: '2027-02-01T00:00:00Z',
        iban: 'FR1',
        identification_hash: 'h',
        institution: 'Revolut',
        country: 'FR',
      },
      NOW,
    );
    expect(link.validUntil).toBe('2027-02-01T00:00:00.000Z');
    expect(link.iban).toBe('FR1');
    expect(link.hash).toBe('h');
    expect(link.linkedAt).toBe(NOW.toISOString());
  });

  it('assumes the 90 days we asked for when the bank says nothing', () => {
    const link = buildBankLink({ account_id: 'uid' }, NOW);
    expect(link.validUntil).toBe('2027-03-09T12:00:00.000Z');
    expect(link.iban).toBeNull();
  });
});

describe('bankLinkState', () => {
  it('is ok with more than 14 days left', () => {
    const link = linkWith({ validUntil: '2026-12-24T12:00:01.000Z' });
    expect(bankLinkState(link, NOW)).toBe('ok');
  });

  it('turns to soon at exactly 14 days left', () => {
    const link = linkWith({ validUntil: '2026-12-23T12:00:00.000Z' });
    expect(bankLinkDaysLeft(link, NOW)).toBe(14);
    expect(bankLinkState(link, NOW)).toBe('soon');
  });

  it('counts part of a day as a day', () => {
    const link = linkWith({ validUntil: '2026-12-10T00:00:00.000Z' });
    expect(bankLinkDaysLeft(link, NOW)).toBe(1);
    expect(bankLinkState(link, NOW)).toBe('soon');
  });

  it('is expired once the end date has passed', () => {
    const link = linkWith({ validUntil: '2026-12-09T12:00:00.000Z' });
    expect(bankLinkState(link, NOW)).toBe('expired');
  });
});

describe('findLinkedAccountId', () => {
  const links = {
    a: linkWith({ hash: 'ha', iban: 'FR-A' }),
    b: linkWith({ hash: 'hb', iban: 'FR-B' }),
  };

  it('prefers the fingerprint over the IBAN', () => {
    expect(
      findLinkedAccountId({ identification_hash: 'hb', iban: 'FR-A' }, links),
    ).toBe('b');
  });

  it('falls back to the IBAN', () => {
    expect(findLinkedAccountId({ iban: 'FR-A' }, links)).toBe('a');
  });

  it('does not offer an account twice', () => {
    expect(findLinkedAccountId({ iban: 'FR-A' }, links, new Set(['a']))).toBe(
      null,
    );
  });

  it('gives null for an account never linked before', () => {
    expect(findLinkedAccountId({ iban: 'FR-Z' }, links)).toBeNull();
    expect(findLinkedAccountId({}, links)).toBeNull();
  });
});

describe('matchReconnectedAccounts', () => {
  const links = {
    a: linkWith({ hash: 'ha', iban: 'FR-A' }),
    b: linkWith({ hash: 'hb', iban: 'FR-B' }),
  };

  it('is complete when every expected account found its partner', () => {
    const result = matchReconnectedAccounts(
      [
        { account_id: 'new-1', iban: 'FR-B' },
        { account_id: 'new-2', iban: 'FR-A' },
        { account_id: 'new-3', iban: 'FR-NEW' },
      ],
      links,
      ['a', 'b'],
    );
    expect(result.complete).toBe(true);
    expect(result.pairs.map(p => [p.external.account_id, p.accountId])).toEqual(
      [
        ['new-1', 'b'],
        ['new-2', 'a'],
      ],
    );
  });

  it('is not complete when an expected account is missing', () => {
    const result = matchReconnectedAccounts(
      [{ account_id: 'new-1', iban: 'FR-A' }],
      links,
      ['a', 'b'],
    );
    expect(result.complete).toBe(false);
    expect(result.pairs).toHaveLength(1);
  });

  it('is never complete when nothing was expected', () => {
    expect(matchReconnectedAccounts([], links, []).complete).toBe(false);
  });
});
