import type { ReactNode, RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import { css } from '@emotion/css';
import { useQuery } from '@tanstack/react-query';

import { PrivacyFilter } from '#components/PrivacyFilter';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';
import { useNavigate } from '#hooks/useNavigate';
import { aqlQuery } from '#queries/aqlQuery';

import { GwPopover } from './GwPopover';
import { splitEmoji } from './planUtils';
import { gw, rightAlignedPrivacy, scrollAreaClass } from './tokens';
import { formatIn, useFx } from './useCurrency';

type ActivityRow = {
  id: string;
  date: string;
  /** In the budget's currency. */
  amount: number;
  /** As typed, in the account's own currency. */
  ownAmount: number;
  accountId: string;
  notes: string | null;
  accountName: string | null;
  payeeName: string | null;
  importedPayee: string | null;
};

type ActivityPopoverProps = {
  triggerRef: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onClose: () => void;
  categoryId: string;
  categoryName: string;
  month: string;
  onViewAll: () => void;
};

/**
 * YNAB-style quick look at a category's activity for one month, without
 * leaving the Plan screen. "View in All Accounts" opens the full register.
 */
export function ActivityPopover({
  triggerRef,
  isOpen,
  onClose,
  categoryId,
  categoryName,
  month,
  onViewAll,
}: ActivityPopoverProps) {
  return (
    <GwPopover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={open => !open && onClose()}
      placement="bottom"
      width={560}
      style={{
        maxWidth: 'calc(100vw - 32px)',
        padding: 0,
        fontFamily: gw.font,
      }}
    >
      {isOpen && (
        <ActivityBody
          categoryId={categoryId}
          categoryName={categoryName}
          month={month}
          onClose={onClose}
          onViewAll={onViewAll}
        />
      )}
    </GwPopover>
  );
}

function ActivityBody({
  categoryId,
  categoryName,
  month,
  onClose,
  onViewAll,
}: Omit<ActivityPopoverProps, 'triggerRef' | 'isOpen'>) {
  const { t } = useTranslation();
  const fx = useFx();
  const ownText = (row: ActivityRow) => {
    const code = fx.currencyOf(row.accountId)?.code;
    return code ? formatIn(row.ownAmount, code) : undefined;
  };
  const { data: rows } = useQuery({
    queryKey: ['guapwise-plan', 'activity', categoryId, month],
    gcTime: 0,
    queryFn: async () => {
      const { data } = await aqlQuery(
        q('transactions')
          .filter({
            category: categoryId,
            date: {
              $gte: monthUtils.firstDayOfMonth(month),
              $lte: monthUtils.lastDayOfMonth(month),
            },
          })
          .orderBy([{ date: 'desc' }, { amount: 'asc' }])
          .select([
            'id',
            'date',
            { amount: { $budgetAmount: '$amount' } },
            { ownAmount: 'amount' },
            { accountId: 'account' },
            'notes',
            { accountName: 'account.name' },
            { payeeName: 'payee.name' },
            { importedPayee: 'imported_payee' },
          ]),
      );
      return data as ActivityRow[];
    },
  });

  return (
    <TransactionsSheet
      title={t('Payments')}
      categoryName={categoryName}
      subtitle={monthUtils.format(month, 'MMMM yyyy')}
      rows={(rows ?? []).map(row => ({
        id: row.id,
        date: row.date,
        amount: row.amount,
        inOwnCurrency: ownText(row),
        account: row.accountName,
        payee: row.payeeName || row.importedPayee || '',
        memo: row.notes,
      }))}
      isLoading={rows == null}
      emptyText={t('No activity this month.')}
      // A picked row opens the same filtered list as View in All Accounts.
      linkState={{
        categoryId,
        filterConditions: [
          { field: 'category', op: 'is', value: categoryId, type: 'id' },
          {
            field: 'date',
            op: 'is',
            value: month,
            options: { month: true },
            type: 'date',
          },
        ],
      }}
      footer={
        <>
          <FooterButton onPress={onViewAll}>
            <Trans>View in All Accounts</Trans>
          </FooterButton>
          <FooterButton isPrimary onPress={onClose}>
            <Trans>Close</Trans>
          </FooterButton>
        </>
      }
    />
  );
}

export type SheetRow = {
  /** The transaction's id, or `preview/...` for an upcoming one. */
  id: string;
  date: string;
  amount: number;
  /** The amount as typed, for an account in another currency. */
  inOwnCurrency?: string;
  account: string | null;
  payee: string;
  memo: string | null;
};

/**
 * The table inside the Activity and Upcoming pop-ups, so both look alike.
 * Picking a row opens All Accounts with that transaction selected.
 */
export function TransactionsSheet({
  title,
  categoryName,
  subtitle,
  rows,
  isLoading = false,
  emptyText,
  footer,
  linkState,
}: {
  title: string;
  categoryName: string;
  subtitle?: string;
  rows: SheetRow[];
  isLoading?: boolean;
  emptyText: string;
  footer: ReactNode;
  /** More for All Accounts to show, such as the filter it opens with. */
  linkState?: Record<string, unknown>;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const navigate = useNavigate();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const { emoji, label } = splitEmoji(categoryName);

  const openTransaction = (id: string) => {
    void navigate('/accounts', {
      state: {
        ...linkState,
        goBack: true,
        focusTransactionId: id,
        selectFocusedTransaction: true,
      },
    });
  };

  const cell = css({
    padding: '9px 12px',
    borderBottom: `1px solid ${gw.line}`,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    maxWidth: 140,
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '16px 18px 10px' }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{title}</h2>
        <span style={{ fontSize: 13, color: gw.muted }}>
          {emoji && <span aria-hidden="true">{emoji} </span>}
          {label}
          {subtitle ? ` · ${subtitle}` : ''}
        </span>
      </div>
      <div
        className={scrollAreaClass}
        style={{ maxHeight: 320, overflowY: 'auto' }}
      >
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: 13,
            tableLayout: 'auto',
          }}
        >
          <thead>
            <tr
              className={css({
                '& th': {
                  position: 'sticky',
                  top: 0,
                  padding: '8px 12px',
                  background: gw.surfaceRaised,
                  color: gw.muted,
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                  textAlign: 'left',
                },
              })}
            >
              <th scope="col">
                <Trans>Account</Trans>
              </th>
              <th scope="col">
                <Trans>Date</Trans>
              </th>
              <th scope="col">
                <Trans>Payee</Trans>
              </th>
              <th scope="col">
                <Trans>Memo</Trans>
              </th>
              <th scope="col" style={{ textAlign: 'right' }}>
                <Trans>Amount</Trans>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr
                key={row.id}
                tabIndex={0}
                title={t('Open in All Accounts')}
                onClick={() => openTransaction(row.id)}
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    openTransaction(row.id);
                  }
                }}
                className={css({
                  cursor: 'pointer',
                  outline: 'none',
                  '&:hover, &:focus-visible': { background: gw.tile },
                })}
              >
                <td className={cell}>{row.account || '–'}</td>
                <td className={cell}>
                  {monthUtils.format(row.date, dateFormat)}
                </td>
                <td className={cell}>{row.payee}</td>
                <td className={cell} style={{ color: gw.muted }}>
                  {row.memo}
                </td>
                <td
                  className={cell}
                  style={{
                    textAlign: 'right',
                    fontWeight: 600,
                    fontVariantNumeric: 'tabular-nums',
                    color: row.amount > 0 ? gw.green : gw.text,
                  }}
                >
                  <PrivacyFilter style={rightAlignedPrivacy}>
                    {format(row.amount, 'financial-with-sign')}
                    {row.inOwnCurrency && (
                      <span
                        style={{
                          display: 'block',
                          fontSize: 11.5,
                          fontWeight: 500,
                          color: gw.muted,
                        }}
                      >
                        {row.inOwnCurrency}
                      </span>
                    )}
                  </PrivacyFilter>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!isLoading && rows.length === 0 && (
          <p style={{ margin: 0, padding: '14px 18px', color: gw.muted }}>
            {emptyText}
          </p>
        )}
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          gap: 8,
          padding: 12,
          borderTop: `1px solid ${gw.line}`,
        }}
      >
        {footer}
      </div>
    </div>
  );
}

export function FooterButton({
  children,
  isPrimary,
  onPress,
}: {
  children: ReactNode;
  isPrimary?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={css({
        minHeight: 36,
        padding: '0 14px',
        borderRadius: 10,
        border: 0,
        background: isPrimary ? gw.gold : gw.tile,
        color: isPrimary ? gw.onGold : gw.text,
        font: 'inherit',
        fontSize: 14,
        fontWeight: 700,
        cursor: 'pointer',
        '&:hover': { background: isPrimary ? gw.goldHover : gw.tileHover },
      })}
    >
      {children}
    </button>
  );
}
