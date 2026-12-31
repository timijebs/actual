import { useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { amountToCurrency } from '@actual-app/core/shared/util';
import { css } from '@emotion/css';

import { FinancialText } from '#components/FinancialText';
import { gw } from '#components/guapwise/tokens';
import {
  applyFieldMappings,
  formatDate,
  parseAmountFields,
  parseDate,
} from '#components/modals/ImportTransactionsModal/utils';
import type {
  DateFormat,
  FieldMapping,
  ImportTransaction,
} from '#components/modals/ImportTransactionsModal/utils';

/** How many payments show at first, and how many more each time. */
const PAGE_SIZE = 100;

/** How the file is read: the same choices as in the options below it. */
export type ImportReading = {
  fieldMappings: FieldMapping | null;
  /** Null when the file's own format already says which day it is. */
  parseDateFormat: DateFormat | null;
  isDateRaw: boolean;
  splitMode: boolean;
  inOutMode: boolean;
  outValue: string;
  flipAmount: boolean;
  multiplierAmount: string;
};

export type ImportState =
  | 'new'
  | 'left-out'
  | 'known'
  | 'again'
  | 'updates'
  | 'deleted-by-rule';

type StateFlags = Pick<
  ImportTransaction,
  'existing' | 'ignored' | 'selected' | 'selected_merge'
> & { tombstone?: ImportTransaction[string] };

/** What will happen to a payment of the file when Import is pressed. */
export function importStateOf({
  existing,
  ignored,
  selected,
  selected_merge,
  tombstone,
}: StateFlags): ImportState {
  if (tombstone) return 'deleted-by-rule';
  if (ignored) return selected ? 'again' : 'known';
  if (!selected) return 'left-out';
  if (existing) return selected_merge ? 'updates' : 'again';
  return 'new';
}

/** One payment of the file, read with the current choices. */
export function readImportRow(
  transaction: ImportTransaction,
  reading: ImportReading,
) {
  const mapped = reading.fieldMappings
    ? applyFieldMappings(transaction, reading.fieldMappings)
    : transaction;
  const rawDate = mapped.date ?? null;
  const date = reading.isDateRaw
    ? reading.parseDateFormat
      ? parseDate(rawDate, reading.parseDateFormat)
      : null
    : rawDate;
  const { amount } = parseAmountFields(
    mapped,
    reading.splitMode,
    reading.inOutMode,
    reading.outValue,
    reading.flipAmount,
    reading.multiplierAmount,
  );
  return { mapped, rawDate, date, amount: amount || 0 };
}

/**
 * Whether the file is probably read wrongly: a date that does not fit, or
 * nothing but zeros. Then the choices show straight away.
 */
export function looksMisread(
  transactions: ImportTransaction[],
  reading: ImportReading,
) {
  const rows = transactions
    .filter(each => !each.isMatchedTransaction)
    .slice(0, 20)
    .map(each => readImportRow(each, reading));
  return (
    rows.length > 0 &&
    (rows.some(row => row.date === null) || rows.every(row => !row.amount))
  );
}

/**
 * The payments of a bank file on a phone, one card each: who, how much,
 * when, and what will happen to it. A tap changes that.
 */
export function ImportPreview({
  transactions,
  reading,
  dateFormat,
  categoryNames,
  canLeaveOut,
  onToggle,
}: {
  transactions: ImportTransaction[];
  reading: ImportReading;
  dateFormat: Parameters<typeof formatDate>[1];
  categoryNames: string[];
  /** Off when everything in the file is added, whatever is there already. */
  canLeaveOut: boolean;
  onToggle: (trxId: string) => void;
}) {
  const { t } = useTranslation();
  const [shownCount, setShownCount] = useState(PAGE_SIZE);

  const rows = transactions.filter(each => !each.isMatchedTransaction);
  const knownCount = canLeaveOut
    ? rows.filter(each => importStateOf(each) === 'known').length
    : 0;
  const moreCount = rows.length - shownCount;

  const stateTexts: Record<ImportState, string | null> = {
    new: null,
    'left-out': t('Left out'),
    known: t('Already in GuapWise'),
    again: t('Will be added a second time'),
    updates: t('Already in GuapWise, will be updated'),
    'deleted-by-rule': t('Left out by one of your rules'),
  };

  if (rows.length === 0) {
    return (
      <p style={{ margin: '18px 0', textAlign: 'center', color: gw.muted }}>
        <Trans>There are no payments in this file.</Trans>
      </p>
    );
  }

  return (
    <>
      <p style={{ margin: '4px 0 10px', fontSize: 14, color: gw.muted }}>
        {knownCount === 0 ? (
          canLeaveOut ? (
            <Trans>Tap a payment to leave it out.</Trans>
          ) : (
            <Trans>All of these will be added.</Trans>
          )
        ) : knownCount === rows.length ? (
          <Trans>You already have everything in this file.</Trans>
        ) : (
          <Trans>
            You already have {{ knownCount }} of these {{ total: rows.length }}{' '}
            payments. They are not added again.
          </Trans>
        )}
      </p>
      <ul className={listClass}>
        {rows.slice(0, shownCount).map(row => {
          const { mapped, rawDate, date, amount } = readImportRow(row, reading);
          const state = canLeaveOut ? importStateOf(row) : 'new';
          const isIn =
            state === 'new' || state === 'again' || state === 'updates';
          const category =
            mapped.category && categoryNames.includes(mapped.category)
              ? mapped.category
              : null;
          const details = [category, mapped.notes].filter(Boolean).join(' · ');
          return (
            <li key={row.trx_id}>
              <ToggleRow
                canToggle={canLeaveOut && state !== 'deleted-by-rule'}
                isChecked={isIn}
                onToggle={() => onToggle(row.trx_id)}
              >
                <span style={{ flex: 1, minWidth: 0, opacity: isIn ? 1 : 0.6 }}>
                  <span style={{ display: 'flex', gap: 10 }}>
                    <span className={payeeClass}>
                      {mapped.payee_name || t('No name')}
                    </span>
                    <FinancialText
                      style={{
                        fontWeight: 600,
                        color: amount > 0 ? gw.green : gw.text,
                      }}
                    >
                      {amountToCurrency(amount)}
                    </FinancialText>
                  </span>
                  <span className={detailsClass}>
                    {date === null ? (
                      <span style={{ color: gw.red }}>
                        {rawDate
                          ? t('{{date}} is not a date in this format', {
                              date: rawDate,
                            })
                          : t('No date')}
                      </span>
                    ) : (
                      formatDate(date, dateFormat)
                    )}
                    {details && ` · ${details}`}
                  </span>
                  {stateTexts[state] && (
                    <span
                      style={{ display: 'block', fontSize: 13, color: gw.gold }}
                    >
                      {stateTexts[state]}
                    </span>
                  )}
                </span>
              </ToggleRow>
            </li>
          );
        })}
      </ul>
      {moreCount > 0 && (
        <button
          type="button"
          className={moreClass}
          onClick={() => setShownCount(shownCount + PAGE_SIZE)}
        >
          {t('Show {{count}} more', {
            count: Math.min(moreCount, PAGE_SIZE),
          })}
        </button>
      )}
    </>
  );
}

function ToggleRow({
  canToggle,
  isChecked,
  onToggle,
  children,
}: {
  canToggle: boolean;
  isChecked: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  if (!canToggle) {
    return <div className={rowClass}>{children}</div>;
  }
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={isChecked}
      onClick={onToggle}
      className={rowClass}
    >
      <span
        aria-hidden
        style={{
          display: 'grid',
          placeItems: 'center',
          flexShrink: 0,
          width: 22,
          height: 22,
          marginTop: 1,
          borderRadius: 6,
          border: `2px solid ${isChecked ? gw.gold : gw.muted}`,
          background: isChecked ? gw.gold : 'transparent',
          color: gw.onGold,
          fontSize: 14,
          fontWeight: 800,
          lineHeight: 1,
        }}
      >
        {isChecked ? '✓' : ''}
      </span>
      {children}
    </button>
  );
}

/** The choices about how the file is read, folded away until needed. */
export function ImportReadingFold({
  isOpen,
  onToggle,
  children,
}: {
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div style={{ marginBottom: 8 }}>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className={foldClass}
      >
        <span style={{ flex: 1 }}>
          <Trans>Something looks wrong?</Trans>
        </span>
        <span style={{ color: gw.lilac }}>
          {isOpen ? <Trans>Close</Trans> : <Trans>Change</Trans>}
        </span>
      </button>
      {isOpen && <div className={foldBodyClass}>{children}</div>}
    </div>
  );
}

const listClass = css({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  borderRadius: 12,
  overflow: 'hidden',
  border: `1px solid ${gw.line}`,
  '& > li + li': { borderTop: `1px solid ${gw.line}` },
});

const rowClass = css({
  display: 'flex',
  alignItems: 'flex-start',
  gap: 12,
  width: '100%',
  minHeight: 56,
  padding: '10px 12px',
  border: 0,
  background: gw.surface,
  color: gw.text,
  font: 'inherit',
  fontSize: 15,
  textAlign: 'left',
});

const payeeClass = css({
  flex: 1,
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontWeight: 600,
});

const detailsClass = css({
  display: 'block',
  marginTop: 2,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontSize: 13,
  color: gw.muted,
});

const moreClass = css({
  display: 'block',
  width: '100%',
  minHeight: 44,
  marginTop: 8,
  border: `1px solid ${gw.line}`,
  borderRadius: 10,
  background: 'transparent',
  color: gw.lilac,
  font: 'inherit',
  fontWeight: 600,
});

const foldClass = css({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  width: '100%',
  minHeight: 44,
  padding: '0 12px',
  border: `1px solid ${gw.line}`,
  borderRadius: 12,
  background: gw.surface,
  color: gw.text,
  font: 'inherit',
  fontSize: 14,
  fontWeight: 600,
  textAlign: 'left',
});

const foldBodyClass = css({ padding: '4px 4px 10px' });
