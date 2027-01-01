import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import { css } from '@emotion/css';

import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';
import { useLocale } from '#hooks/useLocale';

import { errorText } from './errorText';
import { GwPopover } from './GwPopover';
import { inputClass } from './TargetEditor';
import { gw } from './tokens';
import { formatIn, useFx } from './useCurrency';

type Found = Awaited<ReturnType<typeof findPayments>>;

function findPayments(id: string) {
  return send('guapwise/bill-payments', { id });
}

const FIRST = 5;

const rowClass = css({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  width: '100%',
  minHeight: 50,
  padding: '7px 12px',
  border: '1px solid transparent',
  borderRadius: 12,
  background: gw.surfaceRaised,
  color: gw.text,
  font: 'inherit',
  fontSize: 14,
  textAlign: 'left',
  cursor: 'pointer',
  '&:hover, &:focus-visible': { borderColor: gw.gold, outline: 'none' },
  '&:disabled': { opacity: 0.5, cursor: 'default' },
});

const cutOff = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} as const;

/**
 * For a bill that was paid without GuapWise seeing it: the payments around
 * its date, the likeliest first. One press links it, and the bill moves on.
 */
export function BillPayments({
  billId,
  onDone,
}: {
  billId: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const fx = useFx();
  const locale = useLocale();
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(FIRST);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    findPayments(billId).then(
      result => isCurrent && setFound(result),
      (e: unknown) => isCurrent && setError(errorText(e, '')),
    );
    return () => {
      isCurrent = false;
    };
  }, [billId]);

  const link = async (transactionId: string) => {
    setIsBusy(true);
    try {
      await send('guapwise/bill-link-payments', {
        id: billId,
        transactionIds: [transactionId],
        isForOpenDate: true,
      });
      onDone();
    } catch (e) {
      setError(errorText(e, ''));
      setIsBusy(false);
    }
  };

  if (error != null) {
    return (
      <p role="alert" style={{ margin: 0, color: gw.red, fontSize: 14 }}>
        {error || t('Something went wrong')}
      </p>
    );
  }
  if (!found) {
    return (
      <p style={{ margin: 0, color: gw.muted, fontSize: 14 }}>
        <Trans>Loading…</Trans>
      </p>
    );
  }

  const amountOf = (payment: { amount: number; accountId: string }) => {
    const code = fx.currencyOf(payment.accountId)?.code;
    return code
      ? formatIn(payment.amount, code)
      : format(payment.amount, 'financial');
  };
  const day = (date: string) => monthUtils.format(date, 'd MMM', locale);
  const words = search.trim().toLowerCase();
  const fits = found.payments.filter(payment =>
    [
      payment.payee,
      payment.account,
      day(payment.date),
      amountOf({ ...payment, amount: Math.abs(payment.amount) }),
    ].some(text => text.toLowerCase().includes(words)),
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div>
        <div style={{ fontSize: 16, fontWeight: 700 }}>
          <Trans>Which payment was it?</Trans>
        </div>
        <div style={{ color: gw.muted, fontSize: 13.5 }}>
          {t('Due {{date}}. The closest ones come first.', {
            date: day(found.dueDate),
          })}
        </div>
      </div>
      {found.payments.length > FIRST && (
        <input
          type="search"
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder={t('Name, day or amount')}
          aria-label={t('Find a payment')}
          className={inputClass}
        />
      )}
      {fits.slice(0, shown).map(payment => (
        <button
          key={payment.id}
          type="button"
          disabled={isBusy}
          className={rowClass}
          onClick={() => void link(payment.id)}
        >
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontWeight: 600, ...cutOff }}>
              {payment.payee || t('No payee')}
            </span>
            <span
              style={{
                display: 'block',
                color: gw.muted,
                fontSize: 12.5,
                ...cutOff,
              }}
            >
              {day(payment.date)} · {payment.account}
            </span>
          </span>
          <PrivacyFilter>
            <span
              style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}
            >
              {amountOf(payment)}
            </span>
          </PrivacyFilter>
        </button>
      ))}
      {fits.length === 0 && (
        <p style={{ margin: 0, color: gw.muted, fontSize: 14 }}>
          {words ? (
            <Trans>Nothing fits that.</Trans>
          ) : (
            <Trans>
              No payment around that day. Once it is in an account, pick it
              here.
            </Trans>
          )}
        </p>
      )}
      {fits.length > shown && (
        <button
          type="button"
          onClick={() => setShown(shown + 20)}
          className={css({
            padding: 6,
            border: 0,
            background: 'transparent',
            color: gw.lilac,
            font: 'inherit',
            fontSize: 14,
            fontWeight: 600,
            cursor: 'pointer',
            '&:hover': { textDecoration: 'underline' },
          })}
        >
          <Trans>Show more</Trans>
        </button>
      )}
    </div>
  );
}

/** The same in a pop-up, from the bar under the register. */
export function BillPaymentsPopover({
  billId,
  triggerRef,
  onClose,
}: {
  billId: string;
  triggerRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  return (
    <GwPopover
      triggerRef={triggerRef}
      placement="top"
      isOpen
      onOpenChange={isOpen => {
        if (!isOpen) onClose();
      }}
      width={400}
      maxHeight={520}
      style={{ padding: 18 }}
    >
      <BillPayments billId={billId} onDone={onClose} />
    </GwPopover>
  );
}
