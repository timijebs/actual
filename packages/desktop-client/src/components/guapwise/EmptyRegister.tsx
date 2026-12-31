import React from 'react';
import { Trans } from 'react-i18next';

import { View } from '@actual-app/components/view';

import { gw } from './tokens';

type EmptyRegisterProps = {
  /** Why the list is empty: it decides what the user can do about it. */
  reason:
    | 'filtered'
    | 'uncategorized'
    | 'account'
    | 'phone'
    | 'phone-account'
    | 'other';
};

/** What an empty list of payments says, instead of only "No transactions". */
export function EmptyRegister({ reason }: EmptyRegisterProps) {
  return (
    <View
      style={{
        padding: '24px 20px',
        textAlign: 'center',
        lineHeight: 1.5,
        color: gw.muted,
      }}
    >
      {reason === 'filtered' ? (
        <Trans>
          No payment fits this search or filter. Clear it to see them all.
        </Trans>
      ) : reason === 'uncategorized' ? (
        <Trans>Every payment has a category. Nothing to sort here.</Trans>
      ) : reason === 'account' ? (
        <Trans>
          Nothing here yet. Add a transaction, or import a file from your bank.
        </Trans>
      ) : reason === 'phone-account' ? (
        <Trans>
          Nothing here yet. Add a payment with the + button, or tap the
          account&apos;s name to import a file from your bank.
        </Trans>
      ) : reason === 'phone' ? (
        <Trans>Nothing here yet. Add a payment with the + button.</Trans>
      ) : (
        <Trans>No payments here yet.</Trans>
      )}
    </View>
  );
}
