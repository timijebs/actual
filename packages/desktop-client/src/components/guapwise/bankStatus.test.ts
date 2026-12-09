import { describe, expect, it } from 'vitest';

import { bankAccountStatus, needsReconnect } from './bankStatus';

const NOW = new Date('2026-12-09T12:00:00.000Z');

type TestAccount = Parameters<typeof bankAccountStatus>[0]['account'];

const linked: TestAccount = {
  bank: 'bank-1',
  closed: 0,
  tombstone: 0,
  bank_sync_status: 'ok',
};

function link(validUntil: string) {
  return {
    validUntil,
    institution: 'LCL',
    country: 'FR',
    iban: null,
    hash: null,
    linkedAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('bankAccountStatus', () => {
  it('ignores accounts that are not linked, closed or deleted', () => {
    const none = { kind: 'none' };
    expect(
      bankAccountStatus({
        account: { ...linked, bank: null },
        link: null,
        now: NOW,
        isSyncing: false,
      }),
    ).toEqual(none);
    expect(
      bankAccountStatus({
        account: { ...linked, closed: 1 },
        link: null,
        now: NOW,
        isSyncing: false,
      }),
    ).toEqual(none);
  });

  it('shows syncing while a sync runs', () => {
    expect(
      bankAccountStatus({
        account: linked,
        link: null,
        now: NOW,
        isSyncing: true,
      }),
    ).toEqual({ kind: 'syncing' });
  });

  it('is fine with a link that has plenty of time left or is unknown', () => {
    const far = link('2027-02-01T00:00:00.000Z');
    expect(
      bankAccountStatus({
        account: linked,
        link: far,
        now: NOW,
        isSyncing: false,
      }),
    ).toEqual({ kind: 'synced' });
    expect(
      bankAccountStatus({
        account: linked,
        link: null,
        now: NOW,
        isSyncing: false,
      }),
    ).toEqual({ kind: 'synced' });
  });

  it('warns within 14 days', () => {
    const status = bankAccountStatus({
      account: linked,
      link: link('2026-12-21T12:00:00.000Z'),
      now: NOW,
      isSyncing: false,
    });
    expect(status).toEqual({ kind: 'soon', daysLeft: 12 });
    expect(needsReconnect(status)).toBe(true);
  });

  it('stops when the link ran out or the bank asked for a new login', () => {
    expect(
      bankAccountStatus({
        account: linked,
        link: link('2026-12-08T00:00:00.000Z'),
        now: NOW,
        isSyncing: false,
      }),
    ).toEqual({ kind: 'stopped' });
    expect(
      bankAccountStatus({
        account: { ...linked, bank_sync_status: 'reauth-required' },
        link: link('2027-02-01T00:00:00.000Z'),
        now: NOW,
        isSyncing: false,
      }),
    ).toEqual({ kind: 'stopped' });
  });

  it('reports other failures as an error, not a reconnect', () => {
    const status = bankAccountStatus({
      account: { ...linked, bank_sync_status: 'rate-limit-exceeded' },
      link: null,
      now: NOW,
      isSyncing: false,
    });
    expect(status).toEqual({ kind: 'error' });
    expect(needsReconnect(status)).toBe(false);
  });
});
