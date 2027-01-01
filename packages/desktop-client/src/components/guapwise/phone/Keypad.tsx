import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import {
  getNumberFormat,
  reapplyThousandSeparators,
} from '@actual-app/core/shared/util';

import { gw } from '#components/guapwise/tokens';
import { formatIn, useEditFormat } from '#components/guapwise/useCurrency';
import { useFormat } from '#hooks/useFormat';

import { PhoneIcon } from './icons';
import { pressKey, sumValue } from './keypadSum';
import type { KeypadDecimals, KeypadKey, KeypadSum } from './keypadSum';
import { Money, pressable } from './ui';

const ROWS: KeypadKey[][] = [
  ['1', '2', '3', 'delete'],
  ['4', '5', '6', '-'],
  ['7', '8', '9', '+'],
];

/** Lower keys on a low screen, so that Save stays in sight. */
export const KEY_HEIGHT = 'clamp(42px, 6.6vh, 54px)';

type KeypadProps = {
  sum: KeypadSum;
  onChange: (sum: KeypadSum) => void;
  /** Enter on a real keyboard. */
  onEnter: () => void;
  /** For an account kept in another currency than the budget. */
  currencyCode?: string;
  /** What sits beside the 0: the button that saves. */
  children: ReactNode;
};

/**
 * GuapWise's own keypad: big keys that never cover the screen, with + and −
 * to change an amount instead of typing it again.
 */
export function Keypad({
  sum,
  onChange,
  onEnter,
  currencyCode,
  children,
}: KeypadProps) {
  const { t } = useTranslation();
  const decimals = useKeypadDecimals(currencyCode);
  const { decimalSeparator } = getNumberFormat({ hideFraction: false });
  const press = (key: KeypadKey) => onChange(pressKey(sum, key, decimals));

  // A real keyboard works too (an iPad, or a laptop's narrow window)
  const latest = useRef({ press, onEnter });
  useEffect(() => {
    latest.current = { press, onEnter };
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { target } = event;
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        (target instanceof HTMLElement && target.closest('input, textarea'))
      ) {
        return;
      }
      const key = keyFrom(event.key);
      if (key) {
        event.preventDefault();
        latest.current.press(key);
      } else if (
        event.key === 'Enter' &&
        !(target instanceof HTMLElement && target.closest('button'))
      ) {
        event.preventDefault();
        latest.current.onEnter();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const names: Partial<Record<KeypadKey, string>> = {
    delete: t('Delete'),
    '+': t('Add to the amount'),
    '-': t('Take away from the amount'),
    '.': t('Decimal point'),
  };

  const renderKey = (key: KeypadKey) => {
    const isSide = key === 'delete' || key === '+' || key === '-';
    return (
      <button
        key={key}
        type="button"
        aria-label={names[key]}
        aria-pressed={key === '+' || key === '-' ? sum.op === key : undefined}
        onClick={() => press(key)}
        className={pressable}
        style={{
          height: KEY_HEIGHT,
          borderRadius: 17,
          display: 'grid',
          placeItems: 'center',
          textAlign: 'center',
          fontSize: 23,
          fontWeight: 600,
          background: isSide ? 'transparent' : gw.surfaceRaised,
          color: isSide ? (sum.op === key ? gw.gold : gw.lilac) : gw.text,
        }}
      >
        {key === 'delete' ? (
          <PhoneIcon name="erase" size={24} />
        ) : key === '+' ? (
          <PhoneIcon name="plus" size={24} />
        ) : key === '-' ? (
          <PhoneIcon name="minus" size={24} />
        ) : key === '.' ? (
          decimalSeparator
        ) : (
          key
        )}
      </button>
    );
  };

  return (
    <div
      style={{
        flexShrink: 0,
        display: 'grid',
        gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
        gap: 8,
      }}
    >
      {ROWS.flat().map(renderKey)}
      {decimals.typed > 0 ? renderKey('.') : <span />}
      {renderKey('0')}
      <div style={{ gridColumn: 'span 2', display: 'flex', gap: 8 }}>
        {children}
      </div>
    </div>
  );
}

function keyFrom(key: string): KeypadKey | null {
  if (/^[0-9]$/.test(key)) return key as KeypadKey;
  if (key === '.' || key === ',') return '.';
  if (key === '+' || key === '-') return key;
  if (key === 'Backspace') return 'delete';
  return null;
}

export function useKeypadDecimals(currencyCode?: string): KeypadDecimals {
  const { hasCents } = useEditFormat(currencyCode);
  // Amounts are kept in hundredths, also for money without cents
  return { places: 2, typed: hasCents ? 2 : 0 };
}

/** The amount as it grows: exactly what was typed, with its currency. */
export function KeypadAmount({
  sum,
  colour,
  size = 46,
  currencyCode,
}: {
  sum: KeypadSum;
  colour?: string;
  size?: number;
  /** For an account kept in another currency than the budget. */
  currencyCode?: string;
}) {
  const format = useFormat();
  const money = (amount: number) =>
    currencyCode ? formatIn(amount, currencyCode) : format(amount, 'financial');
  const { places } = useKeypadDecimals(currencyCode);
  const total = money(sumValue(sum, places));
  const typed = typedText(money(0), sum.typed);
  const shown = sum.op || sum.typed === '' ? total : typed;

  return (
    <div aria-live="polite" style={{ textAlign: 'center' }}>
      <Money
        size={shown.length > 11 ? size * 0.75 : size}
        weight={700}
        colour={colour}
        style={{ letterSpacing: '-0.02em', lineHeight: 1.15 }}
      >
        {shown}
      </Money>
      <div style={{ height: 20, marginTop: 2, color: gw.muted, fontSize: 14 }}>
        {sum.op && (
          <Money size={14} weight={500} colour={gw.muted}>
            {`${money(sum.base)} ${sum.op === '+' ? '+' : '−'} ${
              sum.typed === '' ? '' : typed
            }`}
          </Money>
        )}
      </div>
    </div>
  );
}

/** "60." becomes "€60.": the typed digits in the place of the zero. */
function typedText(zero: string, typed: string) {
  const { decimalSeparator } = getNumberFormat({ hideFraction: false });
  const [whole, fraction] = typed.split('.');
  const digits =
    reapplyThousandSeparators(whole || '0') +
    (fraction === undefined ? '' : decimalSeparator + fraction);
  return zero.replace(/\d(?:[\d.,]*\d)?/, digits);
}
