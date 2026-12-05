import type { ReactNode, RefObject } from 'react';
import { Trans } from 'react-i18next';

import { Popover } from '@actual-app/components/popover';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import { css } from '@emotion/css';
import { useQuery } from '@tanstack/react-query';

import { PrivacyFilter } from '#components/PrivacyFilter';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';
import { aqlQuery } from '#queries/aqlQuery';

import { splitEmoji } from './planUtils';
import { gw } from './tokens';

type ActivityRow = {
  id: string;
  date: string;
  amount: number;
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
    <Popover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={open => !open && onClose()}
      placement="bottom"
      style={{
        width: 560,
        maxWidth: 'calc(100vw - 32px)',
        padding: 0,
        background: gw.surface,
        border: `1px solid ${gw.line}`,
        borderRadius: 14,
        boxShadow: gw.shadow,
        color: gw.text,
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
    </Popover>
  );
}

function ActivityBody({
  categoryId,
  categoryName,
  month,
  onClose,
  onViewAll,
}: Omit<ActivityPopoverProps, 'triggerRef' | 'isOpen'>) {
  const format = useFormat();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const { emoji, label } = splitEmoji(categoryName);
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
            'amount',
            'notes',
            { accountName: 'account.name' },
            { payeeName: 'payee.name' },
            { importedPayee: 'imported_payee' },
          ]),
      );
      return data as ActivityRow[];
    },
  });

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
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
          <Trans>Activity</Trans>
        </h2>
        <span style={{ fontSize: 13, color: gw.muted }}>
          {emoji && <span aria-hidden="true">{emoji} </span>}
          {label} · {monthUtils.format(month, 'MMMM yyyy')}
        </span>
      </div>
      <div style={{ maxHeight: 320, overflowY: 'auto' }}>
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
            {rows?.map(row => (
              <tr key={row.id}>
                <td className={cell}>{row.accountName}</td>
                <td className={cell}>
                  {monthUtils.format(row.date, dateFormat)}
                </td>
                <td className={cell}>
                  {row.payeeName || row.importedPayee || ''}
                </td>
                <td className={cell} style={{ color: gw.muted }}>
                  {row.notes}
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
                  <PrivacyFilter>
                    {format(row.amount, 'financial-with-sign')}
                  </PrivacyFilter>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows && rows.length === 0 && (
          <p style={{ margin: 0, padding: '14px 18px', color: gw.muted }}>
            <Trans>No activity this month.</Trans>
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
        <FooterButton onPress={onViewAll}>
          <Trans>View in All Accounts</Trans>
        </FooterButton>
        <FooterButton isPrimary onPress={onClose}>
          <Trans>Close</Trans>
        </FooterButton>
      </div>
    </div>
  );
}

function FooterButton({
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
