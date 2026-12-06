import type { ReactNode } from 'react';

import { css } from '@emotion/css';

import { gw } from './tokens';

const FIELDS = [
  'date',
  'account',
  'payee',
  'notes',
  'category',
  'debit',
  'credit',
];

/**
 * GuapWise: while adding a transaction, every field shows as its own box,
 * so it's clear what can be filled in before clicking into it.
 */
export const newTransactionFieldsClass = css({
  [FIELDS.map(name => `& [data-testid="row"] [data-testid="${name}"]`).join(
    ', ',
  )]: {
    position: 'relative',
    '&::after': {
      content: '""',
      position: 'absolute',
      inset: '5px 3px',
      border: `1px solid ${gw.line}`,
      borderRadius: 6,
      pointerEvents: 'none',
    },
    // The field being typed in has its own outline.
    '&:focus-within::after': { display: 'none' },
  },
});

/** The faint label an empty field shows while adding a transaction. */
export function FieldPlaceholder({ children }: { children: ReactNode }) {
  return (
    <span
      style={{
        color: gw.muted,
        fontStyle: 'normal',
        fontWeight: 400,
        opacity: 0.7,
      }}
    >
      {children}
    </span>
  );
}
