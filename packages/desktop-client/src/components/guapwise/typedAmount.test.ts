import { setNumberFormat } from '@actual-app/core/shared/util';
import type { NumberFormats } from '@actual-app/core/shared/util';
import { afterEach, describe, expect, it } from 'vitest';

import { formatTypedAmount } from './typedAmount';

/** Types the keys one by one at the end; `<` is backspace. */
function type(keys: string, start = '', decimals = 2) {
  let state = { text: start, caret: start.length };
  for (const key of keys) {
    const { text, caret } = state;
    state =
      key === '<'
        ? formatTypedAmount(
            text.slice(0, caret - 1) + text.slice(caret),
            caret - 1,
            { decimals, inputType: 'deleteContentBackward' },
          )
        : formatTypedAmount(
            text.slice(0, caret) + key + text.slice(caret),
            caret + 1,
            { decimals, inputType: 'insertText' },
          );
  }
  return state.text;
}

function useFormat(format: NumberFormats) {
  setNumberFormat({ format, hideFraction: false });
}

describe('formatTypedAmount', () => {
  afterEach(() => useFormat('comma-dot'));

  it('takes 60 as 60', () => {
    expect(type('60')).toBe('60');
    expect(type('1234567')).toBe('1,234,567');
  });

  it('takes a dot or a comma as the start of the decimals', () => {
    expect(type('12.5')).toBe('12.5');
    expect(type('12,5')).toBe('12.5');
    expect(type('1234,56')).toBe('1,234.56');
    expect(type('.5')).toBe('0.5');
    useFormat('dot-comma');
    expect(type('1234.56')).toBe('1.234,56');
    expect(type('1234,56')).toBe('1.234,56');
    useFormat('space-comma');
    expect(type('1234.56')).toMatch(/^1\s234,56$/);
  });

  it('keeps one separator and two decimals', () => {
    expect(type('12.5.6')).toBe('12.56');
    expect(type('12.567')).toBe('12.56');
  });

  it('deletes one character at a time, down to empty', () => {
    expect(type('<', '1,234')).toBe('123');
    expect(type('<', '12.5')).toBe('12.');
    expect(type('<<', '12.5')).toBe('12');
    expect(type('<<', '12')).toBe('');
  });

  it('does not take a thousands separator for decimals after a delete', () => {
    // 1,234 with the 2 removed
    expect(
      formatTypedAmount('1,34', 2, {
        decimals: 2,
        inputType: 'deleteContentBackward',
      }),
    ).toEqual({ text: '134', caret: 1 });
  });

  it('keeps the caret where a digit was inserted', () => {
    expect(
      formatTypedAmount('1,2934', 4, { decimals: 2, inputType: 'insertText' }),
    ).toEqual({ text: '12,934', caret: 4 });
    expect(
      formatTypedAmount('129.50', 3, { decimals: 2, inputType: 'insertText' }),
    ).toEqual({ text: '129.50', caret: 3 });
  });

  it('has no decimals in a currency without them', () => {
    expect(type('1500', '', 0)).toBe('1,500');
    expect(type('15.', '', 0)).toBe('15');
  });
});
