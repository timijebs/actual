/**
 * Countries GuapWise has touches of its own for: the currency, the example
 * categories and the demo. It is one app for everyone; a country only changes
 * what a new budget starts with, and every bit of it can be changed after.
 */
export const GW_COUNTRIES = ['NG'] as const;
export type GwCountry = (typeof GW_COUNTRIES)[number];

export function readCountry(value: string | null | undefined) {
  const code = value?.trim().toUpperCase();
  return GW_COUNTRIES.find(country => country === code) ?? null;
}

/** The country a budget in this currency belongs to, for the guides. */
export function countryOfCurrency(
  code: string | null | undefined,
): GwCountry | null {
  return code === 'NGN' ? 'NG' : null;
}
