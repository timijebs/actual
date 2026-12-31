/**
 * What the phone's own keypad does with the keys: type an amount, or add to
 * and take away from the one that is there. Amounts are integer cents.
 */
export type KeypadSum = {
  /** The amount before what is being typed. */
  base: number;
  /** Adding to or taking from `base`; null replaces it. */
  op: '+' | '-' | null;
  /** The digits typed so far, with a dot for the decimals. */
  typed: string;
};

export type KeypadKey =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '.'
  | '+'
  | '-'
  | 'delete';

const MOST_DIGITS = 9;

export function startSum(base: number): KeypadSum {
  return { base, op: null, typed: '' };
}

export type KeypadDecimals = {
  /** How many decimals the currency has: 2 for euros, 0 for yen. */
  places: number;
  /** How many can be typed: 0 when the budget hides cents. */
  typed: number;
};

const CENTS: KeypadDecimals = { places: 2, typed: 2 };

export function pressKey(
  sum: KeypadSum,
  key: KeypadKey,
  decimals: KeypadDecimals = CENTS,
): KeypadSum {
  if (key === '+' || key === '-') {
    // Whatever stands there becomes the amount to add to or take from
    return { base: sumValue(sum, decimals.places), op: key, typed: '' };
  }
  if (key === 'delete') {
    const typed = sum.typed.slice(0, -1);
    // Deleting every digit leaves nothing, not the amount from before
    if (typed === '' && !sum.op) return startSum(0);
    if (sum.typed !== '') return { ...sum, typed };
    if (sum.op) return { ...sum, op: null };
    return sum;
  }
  if (key === '.') {
    if (decimals.typed === 0 || sum.typed.includes('.')) return sum;
    return { ...sum, typed: `${sum.typed || '0'}.` };
  }
  const [whole, fraction] = sum.typed.split('.');
  if (fraction !== undefined) {
    return fraction.length >= decimals.typed
      ? sum
      : { ...sum, typed: sum.typed + key };
  }
  if (whole.length >= MOST_DIGITS) return sum;
  // 60 is 60, never 060
  return { ...sum, typed: whole === '0' ? key : whole + key };
}

/** The amount as it stands, in integer cents. */
export function sumValue({ base, op, typed }: KeypadSum, places = 2): number {
  const amount = typedValue(typed, places);
  if (op === '+') return base + amount;
  if (op === '-') return base - amount;
  return typed === '' ? base : amount;
}

export function typedValue(typed: string, places = 2): number {
  const amount = Number(typed === '' ? 0 : typed);
  return Math.round(amount * 10 ** places);
}
