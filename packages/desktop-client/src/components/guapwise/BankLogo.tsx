import { useState } from 'react';

import {
  bankLogoPrefKey,
  readBankLogo,
} from '@actual-app/core/shared/guapwise-bank-logo';
import type { AccountEntity } from '@actual-app/core/types/models';

import { useSelector } from '#redux';

import { gw } from './tokens';
import { useBankLinks } from './useBankStatus';

type LinkedAccount = Pick<AccountEntity, 'id' | 'bank' | 'bankName'>;

/** The logo of the bank an account is linked to, once it is known. */
export function useBankLogo(account: LinkedAccount): string | null {
  const links = useBankLinks();
  const name = account.bankName ?? links[account.id]?.institution;
  const saved = useSelector(state =>
    account.bank && name ? state.prefs.synced[bankLogoPrefKey(name)] : null,
  );
  return readBankLogo(saved);
}

/**
 * A bank's own logo on a white tile, because most are made for white
 * paper. Nothing when the account is not linked or its bank has none.
 */
export function BankLogo({
  account,
  size,
  radius = Math.round(size / 3),
}: {
  account: LinkedAccount;
  size: number;
  radius?: number;
}) {
  const logo = useBankLogo(account);
  // A square logo fills its tile; a wide one, mostly a name, gets a margin
  const [isWide, setIsWide] = useState(false);
  if (!logo) return null;
  return (
    <span
      aria-hidden="true"
      data-testid="bank-logo"
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        display: 'grid',
        placeItems: 'center',
        boxSizing: 'border-box',
        padding: isWide ? Math.max(1, Math.round(size * 0.1)) : 0,
        overflow: 'hidden',
        borderRadius: radius,
        background: gw.white,
      }}
    >
      <img
        src={logo}
        alt=""
        draggable={false}
        onLoad={event => {
          const { naturalWidth, naturalHeight } = event.currentTarget;
          setIsWide(Math.abs(naturalWidth - naturalHeight) > 2);
        }}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
          minHeight: 0,
          objectFit: 'contain',
        }}
      />
    </span>
  );
}
