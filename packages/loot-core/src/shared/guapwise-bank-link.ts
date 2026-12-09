/**
 * GuapWise: how long a bank link (an Enable Banking session) keeps working,
 * and how to pair a freshly approved link with the accounts already in the
 * budget. Pure functions, so both the server and the screens use them.
 */

/** The warning starts this many days before a link stops working. */
export const BANK_LINK_WARN_DAYS = 14;

/** What we asked the bank for when it does not report an end date. */
const FALLBACK_LINK_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

/** What is remembered about one linked account (a synced pref, as JSON). */
export type BankLinkInfo = {
  /** ISO time when the bank link stops working. */
  validUntil: string;
  /** Bank name, as Enable Banking lists it (for reconnecting). */
  institution: string | null;
  /** Two-letter country of the bank (for reconnecting). */
  country: string | null;
  /** The same for every link of one account, unlike Enable Banking's id. */
  iban: string | null;
  /** Enable Banking's own stable fingerprint of the account. */
  hash: string | null;
  /** ISO time the link was approved. */
  linkedAt: string;
};

/** What the sync server tells us about an account when a link is approved. */
export type ExternalBankAccount = {
  account_id: string;
  institution?: string | null;
  iban?: string | null;
  identification_hash?: string | null;
  valid_until?: string | null;
  country?: string | null;
};

export function bankLinkPrefKey(accountId: string) {
  return `guapwise-bank-link-${accountId}` as const;
}

export function isBankLinkPrefKey(key: string) {
  return key.startsWith('guapwise-bank-link-');
}

export function accountIdFromBankLinkKey(key: string) {
  return key.slice('guapwise-bank-link-'.length);
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

export function parseBankLink(
  raw: string | null | undefined,
): BankLinkInfo | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return null;
    const validUntil = 'validUntil' in data ? asText(data.validUntil) : null;
    if (validUntil == null || Number.isNaN(Date.parse(validUntil))) {
      return null;
    }
    return {
      validUntil,
      institution: 'institution' in data ? asText(data.institution) : null,
      country: 'country' in data ? asText(data.country) : null,
      iban: 'iban' in data ? asText(data.iban) : null,
      hash: 'hash' in data ? asText(data.hash) : null,
      linkedAt:
        ('linkedAt' in data ? asText(data.linkedAt) : null) ?? validUntil,
    };
  } catch {
    return null;
  }
}

export function serializeBankLink(info: BankLinkInfo): string {
  return JSON.stringify(info);
}

/** The record to remember when an account is linked or reconnected. */
export function buildBankLink(
  external: ExternalBankAccount,
  now: Date,
): BankLinkInfo {
  const reported = external.valid_until;
  const validUntil =
    reported && !Number.isNaN(Date.parse(reported))
      ? new Date(reported).toISOString()
      : new Date(now.getTime() + FALLBACK_LINK_DAYS * DAY_MS).toISOString();

  return {
    validUntil,
    institution: external.institution ?? null,
    country: external.country ?? null,
    iban: external.iban ?? null,
    hash: external.identification_hash ?? null,
    linkedAt: now.toISOString(),
  };
}

export type BankLinkState = 'ok' | 'soon' | 'expired';

export function bankLinkDaysLeft(link: BankLinkInfo, now: Date): number {
  return Math.ceil((Date.parse(link.validUntil) - now.getTime()) / DAY_MS);
}

export function bankLinkState(link: BankLinkInfo, now: Date): BankLinkState {
  if (Date.parse(link.validUntil) <= now.getTime()) return 'expired';
  return bankLinkDaysLeft(link, now) <= BANK_LINK_WARN_DAYS ? 'soon' : 'ok';
}

/**
 * Which budget account an external account belongs to, going by what was
 * remembered when it was last linked. The stable fingerprint is trusted
 * first, then the IBAN. Accounts in `taken` are never offered twice.
 */
export function findLinkedAccountId(
  external: Pick<ExternalBankAccount, 'iban' | 'identification_hash'>,
  links: Record<string, BankLinkInfo>,
  taken: ReadonlySet<string> = new Set(),
): string | null {
  const candidates = Object.entries(links).filter(([id]) => !taken.has(id));
  const hash = external.identification_hash;
  if (hash) {
    const byHash = candidates.find(([, link]) => link.hash === hash);
    if (byHash) return byHash[0];
  }
  const iban = external.iban;
  if (iban) {
    const byIban = candidates.find(([, link]) => link.iban === iban);
    if (byIban) return byIban[0];
  }
  return null;
}

/**
 * Pairs every external account with the budget account it was linked to
 * before. `complete` is true when every account of `expectedIds` found its
 * partner, which is when a reconnect needs no questions asked.
 */
export function matchReconnectedAccounts<T extends ExternalBankAccount>(
  externals: T[],
  links: Record<string, BankLinkInfo>,
  expectedIds: string[],
): {
  pairs: Array<{ external: T; accountId: string }>;
  complete: boolean;
} {
  const taken = new Set<string>();
  const pairs: Array<{ external: T; accountId: string }> = [];
  for (const external of externals) {
    const accountId = findLinkedAccountId(external, links, taken);
    if (accountId) {
      taken.add(accountId);
      pairs.push({ external, accountId });
    }
  }
  const complete =
    expectedIds.length > 0 && expectedIds.every(id => taken.has(id));
  return { pairs, complete };
}
