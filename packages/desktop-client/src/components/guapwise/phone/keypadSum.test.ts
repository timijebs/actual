import { describe, expect, it } from 'vitest';

import { pressKey, startSum, sumValue } from './keypadSum';
import type { KeypadDecimals, KeypadKey, KeypadSum } from './keypadSum';

function press(from: KeypadSum, keys: string, decimals?: KeypadDecimals) {
  return [...keys].reduce(
    (sum, key) =>
      pressKey(sum, (key === '<' ? 'delete' : key) as KeypadKey, decimals),
    from,
  );
}

const typed = (from: number, keys: string) =>
  sumValue(press(startSum(from), keys));

describe('the phone keypad', () => {
  it('keeps the amount until a key is pressed', () => {
    expect(typed(12000, '')).toBe(12000);
  });

  it('replaces the amount with what is typed: 60 is 60.00', () => {
    expect(typed(12000, '60')).toBe(6000);
    expect(typed(12000, '60.5')).toBe(6050);
    expect(typed(12000, '.5')).toBe(50);
    expect(typed(0, '007')).toBe(700);
  });

  it('adds to and takes from the amount that was there', () => {
    expect(typed(12000, '+20')).toBe(14000);
    expect(typed(12000, '-20.25')).toBe(9975);
    expect(typed(12000, '+20+5')).toBe(14500);
    expect(typed(0, '12+3-5')).toBe(1000);
  });

  it('can go below zero, for money taken back out', () => {
    expect(typed(1000, '-25')).toBe(-1500);
  });

  it('keeps cents exact', () => {
    expect(typed(0, '1.15')).toBe(115);
    expect(typed(0, '0.29')).toBe(29);
    expect(typed(0, '4.35+0.1')).toBe(445);
  });

  it('takes one step back at a time, then clears', () => {
    expect(typed(12000, '65<')).toBe(600);
    expect(typed(12000, '+5<')).toBe(12000);
    expect(press(startSum(12000), '+5<<')).toEqual(startSum(12000));
    expect(typed(12000, '<')).toBe(0);
  });

  it('goes back to nothing when all that was typed is deleted', () => {
    expect(typed(12000, '65<<')).toBe(0);
  });

  it('allows one decimal point and no more decimals than the currency has', () => {
    expect(typed(0, '1.2.3')).toBe(123);
    expect(typed(0, '1.239')).toBe(123);
  });

  it('has no decimals to type when the currency or the budget has none', () => {
    const yen = { places: 0, typed: 0 };
    expect(sumValue(press(startSum(0), '12.5', yen), 0)).toBe(125);
    const hiddenCents = { places: 2, typed: 0 };
    expect(sumValue(press(startSum(100), '12+3', hiddenCents), 2)).toBe(1500);
  });

  it('stops at nine digits', () => {
    expect(press(startSum(0), '1234567890123').typed).toBe('123456789');
  });
});
