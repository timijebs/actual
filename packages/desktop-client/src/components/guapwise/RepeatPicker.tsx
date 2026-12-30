import { createContext, useState } from 'react';
import type { MouseEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { css } from '@emotion/css';

import type { RepeatChoice } from '#util/schedule-actions';

import { gw } from './tokens';

type RepeatPickerProps = {
  value: RepeatChoice;
  onChange: (value: RepeatChoice) => void;
};

// The date field stays focused while this is used, so the calendar stays
// open: nothing here takes the focus on a mouse press.
const keepFocus = (event: MouseEvent) => event.preventDefault();

/** "Repeat" under the calendar of a transaction being added, like YNAB. */
export function RepeatPicker({ value, onChange }: RepeatPickerProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const labels: Record<RepeatChoice, string> = {
    never: t('Never'),
    weekly: t('Weekly'),
    'every-other-week': t('Every other week'),
    'every-4-weeks': t('Every 4 weeks'),
    monthly: t('Monthly'),
    'every-other-month': t('Every other month'),
    'every-3-months': t('Every 3 months'),
    'twice-a-year': t('Twice a year'),
    yearly: t('Yearly'),
  };
  const choices = Object.keys(labels) as RepeatChoice[];

  return (
    <div
      style={{
        padding: '8px 10px 10px',
        borderTop: `1px solid ${gw.line}`,
        background: gw.surface,
        borderRadius: '0 0 8px 8px',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <button
        type="button"
        data-guide="repeat"
        onMouseDown={keepFocus}
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        className={css({
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '6px 10px',
          borderRadius: 8,
          border: `1px solid ${value === 'never' ? gw.line : gw.gold}`,
          background: gw.surfaceRaised,
          color: value === 'never' ? gw.text : gw.gold,
          font: 'inherit',
          fontSize: 13,
          cursor: 'pointer',
        })}
      >
        <span>
          <Trans>Repeat:</Trans> {labels[value]}
        </span>
        <span aria-hidden="true">{isOpen ? '▴' : '▾'}</span>
      </button>
      {isOpen && (
        <div
          role="listbox"
          aria-label={t('Repeat')}
          style={{ display: 'flex', flexDirection: 'column', gap: 2 }}
        >
          {choices.map(choice => (
            <button
              key={choice}
              type="button"
              role="option"
              aria-selected={choice === value}
              onMouseDown={keepFocus}
              onClick={() => {
                onChange(choice);
                setIsOpen(false);
              }}
              className={css({
                padding: '5px 10px',
                borderRadius: 6,
                border: 0,
                background: choice === value ? gw.goldSoft : 'transparent',
                color: choice === value ? gw.gold : gw.text,
                font: 'inherit',
                fontSize: 13,
                textAlign: 'left',
                cursor: 'pointer',
                '&:hover': { background: gw.tile },
              })}
            >
              {labels[choice]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The Repeat choice of the transaction being added. */
export const NewTransactionRepeatContext = createContext<{
  value: RepeatChoice;
  onChange: (value: RepeatChoice) => void;
} | null>(null);
