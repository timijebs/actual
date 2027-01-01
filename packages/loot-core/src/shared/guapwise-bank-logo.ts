/**
 * GuapWise: the logos of linked banks, kept with the budget (a synced pref
 * per bank) so every device shows them, also without a connection.
 */
const PREFIX = 'guapwise-bank-logo-';

export function bankLogoPrefKey(bank: string) {
  const slug = bank
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');
  return `${PREFIX}${slug}` as const;
}

/** A saved logo, or null when it is not a picture we can show. */
export function readBankLogo(value: unknown): string | null {
  return typeof value === 'string' &&
    /^data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+$/.test(value)
    ? value
    : null;
}
