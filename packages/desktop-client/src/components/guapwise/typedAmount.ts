import {
  getNumberFormat,
  reapplyThousandSeparators,
} from '@actual-app/core/shared/util';

type TypedAmount = {
  text: string;
  caret: number;
};

type TypedAmountOptions = {
  /** How many decimals the amount can have; 0 for whole units only. */
  decimals: number;
  /** The `inputType` of the edit, to tell deleting from typing. */
  inputType?: string;
};

/**
 * Tidies an amount while it is typed: 60 is 60, and 60.5 is 60.50 once done.
 * A dot and a comma both start the decimals, whatever the number format, as
 * a phone's keypad may only have one of them.
 */
export function formatTypedAmount(
  raw: string,
  caret: number,
  { decimals, inputType = '' }: TypedAmountOptions,
): TypedAmount {
  const { decimalSeparator } = getNumberFormat({ hideFraction: false });
  const typedSeparatorAt =
    !inputType.startsWith('delete') && /[.,]/.test(raw[caret - 1] ?? '')
      ? caret - 1
      : -1;
  const existing = [...raw].findIndex(
    (char, index) => char === decimalSeparator && index !== typedSeparatorAt,
  );
  const separatorAt = existing === -1 ? typedSeparatorAt : existing;

  const digitsOf = (part: string) => part.replace(/\D/g, '');
  const whole = digitsOf(
    separatorAt === -1 ? raw : raw.slice(0, separatorAt),
  ).replace(/^0+(?=\d)/, '');
  const hasDecimals = separatorAt !== -1 && decimals > 0;
  if (whole === '' && !hasDecimals) {
    return { text: '', caret: 0 };
  }
  const text =
    reapplyThousandSeparators(whole || '0') +
    (hasDecimals
      ? decimalSeparator +
        digitsOf(raw.slice(separatorAt + 1)).slice(0, decimals)
      : '');

  // The caret stays behind the character that was typed: count what counts
  // (digits and the decimal separator) after it, and walk back that far
  let after = digitsOf(raw.slice(caret)).length;
  if (hasDecimals && separatorAt >= caret) after++;
  const counts = (char: string) => /\d/.test(char) || char === decimalSeparator;
  let position = text.length;
  while (position > 0 && after > 0) {
    position--;
    if (counts(text[position])) after--;
  }
  // Against the digit before it, so backspace removes a digit and not a
  // thousands separator that would only be put back
  if (inputType !== 'deleteContentForward') {
    while (position > 0 && !counts(text[position - 1])) position--;
  }
  return { text, caret: position };
}
