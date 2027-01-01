import { useMemo, useRef, useState } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useTranslation } from 'react-i18next';

import { Menu } from '@actual-app/components/menu';
import { PAY_IN_N_MAX } from '@actual-app/core/shared/guapwise-pay-in-n';
import { validForMerge } from '@actual-app/core/shared/merge';
import { q } from '@actual-app/core/shared/query';
import {
  extractScheduleConds,
  scheduleIsRecurring,
} from '@actual-app/core/shared/schedules';
import { isPreviewId } from '@actual-app/core/shared/transactions';
import { validForTransfer } from '@actual-app/core/shared/transfer';
import type { TransactionEntity } from '@actual-app/core/types/models';

import { BillPaymentsPopover } from '#components/guapwise/BillPayments';
import { PayInNPopover } from '#components/guapwise/PayInN';
import { RefundPopover } from '#components/guapwise/Refunds';
import {
  canSplitOffOwed,
  SplitOwedPopover,
} from '#components/guapwise/SplitOwed';
import { useFx } from '#components/guapwise/useCurrency';
import { SelectedItemsButton } from '#components/table';
import { useSchedules } from '#hooks/useSchedules';
import { useSelectedDispatch, useSelectedItems } from '#hooks/useSelected';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

type SelectedTransactionsButtonProps = {
  getTransaction: (id: string) => TransactionEntity | undefined;
  onShow: (selectedIds: string[]) => void;
  onDuplicate: (selectedIds: string[]) => void;
  onDelete: (selectedIds: string[]) => void;
  onEdit: (
    type:
      | 'date'
      | 'amount'
      | 'account'
      | 'payee'
      | 'notes'
      | 'category'
      | 'cleared',
    selectedIds: string[],
  ) => void;
  onLinkSchedule: (selectedIds: string[]) => void;
  onUnlinkSchedule: (selectedIds: string[]) => void;
  onCreateRule: (selectedIds: string[]) => void;
  onRunRules: (selectedIds: string[]) => void;
  onSetTransfer: (selectedIds: string[]) => void;
  onScheduleAction: (
    action: 'post-transaction' | 'post-transaction-today' | 'skip' | 'complete',
    selectedIds: TransactionEntity['id'][],
  ) => void;
  showMakeTransfer: boolean;
  onMakeAsSplitTransaction: (selectedIds: string[]) => void;
  onMakeAsNonSplitTransactions: (selectedIds: string[]) => void;
  onMergeTransactions: (selectedIds: string[]) => void;
  /** GuapWise: show as the floating bar at the bottom of the register. */
  isBar?: boolean;
};

export function SelectedTransactionsButton({
  getTransaction,
  onShow,
  onDuplicate,
  onDelete,
  onEdit,
  onLinkSchedule,
  onUnlinkSchedule,
  onCreateRule,
  onRunRules,
  onSetTransfer,
  onScheduleAction,
  showMakeTransfer,
  onMakeAsSplitTransaction,
  onMakeAsNonSplitTransactions,
  onMergeTransactions,
  isBar = false,
}: SelectedTransactionsButtonProps) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const selectedItems = useSelectedItems();
  const selectedIds = useMemo(() => [...selectedItems], [selectedItems]);
  const dispatchSelected = useSelectedDispatch();
  const barRef = useRef<HTMLDivElement>(null);
  const [payInNPayments, setPayInNPayments] = useState<
    TransactionEntity[] | null
  >(null);
  // GuapWise: one payment going out (often synced from the bank) can be
  // turned into the first instalment of a Pay in N plan; for a plan already
  // under way, every payment made so far, all from the same account.
  // Offered for any selection of payments going out; the Pay in N pop-up
  // explains anything that stops them from becoming a plan.
  // Not for accounts in another currency: plans and refunds add up amounts.
  const fx = useFx();
  const payInNCandidate = (() => {
    if (
      selectedIds.length === 0 ||
      selectedIds.length >= PAY_IN_N_MAX ||
      selectedIds.some(id => isPreviewId(id))
    ) {
      return null;
    }
    const payments: TransactionEntity[] = [];
    for (const id of selectedIds) {
      const transaction = getTransaction(id);
      if (
        !transaction ||
        transaction.amount >= 0 ||
        transaction.is_parent ||
        transaction.is_child ||
        fx.currencyOf(transaction.account)
      ) {
        return null;
      }
      payments.push(transaction);
    }
    return payments.sort((a, b) => a.date.localeCompare(b.date));
  })();

  // GuapWise: one purchase can be marked "refund due", and money coming back
  // can be linked to the purchase it pays back.
  const [refundId, setRefundId] = useState<string | null>(null);
  const refundCandidate = (() => {
    if (selectedIds.length !== 1 || isPreviewId(selectedIds[0])) {
      return null;
    }
    const transaction = getTransaction(selectedIds[0]);
    return transaction &&
      transaction.amount !== 0 &&
      !transaction.transfer_id &&
      !fx.currencyOf(transaction.account)
      ? transaction
      : null;
  })();

  // GuapWise: split off what others owe from one purchase paid for a group.
  const [splitOwed, setSplitOwed] = useState<TransactionEntity | null>(null);
  const splitOwedCandidate =
    refundCandidate && canSplitOffOwed(refundCandidate)
      ? refundCandidate
      : null;

  // GuapWise: a bill that was paid without GuapWise seeing it
  const [paidBillId, setPaidBillId] = useState<string | null>(null);

  const scheduleIds = useMemo(() => {
    return selectedIds
      .filter(id => isPreviewId(id))
      .map(id => id.split('/')[1]);
  }, [selectedIds]);

  const scheduleQuery = useMemo(() => {
    return q('schedules')
      .filter({ id: { $oneof: scheduleIds } })
      .select('*');
  }, [scheduleIds]);

  const { schedules: selectedSchedules } = useSchedules({
    query: scheduleQuery,
  });

  const types = useMemo(() => {
    const items = selectedIds;
    return {
      preview: !!items.find(id => isPreviewId(id)),
      trans: !!items.find(id => !isPreviewId(id)),
    };
  }, [selectedIds]);

  const ambiguousDuplication = useMemo(() => {
    const transactions = selectedIds.map(id => getTransaction(id));

    return transactions.some(tx => tx && tx.is_child);
  }, [selectedIds, getTransaction]);

  const linked = useMemo(() => {
    return (
      !types.preview &&
      selectedIds.every(id => {
        const t = getTransaction(id);
        return t && t.schedule;
      })
    );
  }, [types.preview, selectedIds, getTransaction]);

  const twoTransactions: [TransactionEntity, TransactionEntity] | undefined =
    useMemo(() => {
      if (selectedIds?.length !== 2) {
        return undefined;
      }
      const [t0, t1] = selectedIds.map(getTransaction);
      // previously selected transactions aren't always present in current transaction list
      if (!t0 || !t1) {
        return undefined;
      }

      return [t0, t1];
    }, [selectedIds, getTransaction]);

  const canBeTransfer = useMemo(() => {
    // only two selected
    if (!twoTransactions) {
      return false;
    }
    const [fromTrans, toTrans] = twoTransactions;
    return validForTransfer(fromTrans, toTrans);
  }, [twoTransactions]);

  const canMerge = useMemo(() => {
    return Boolean(
      twoTransactions && validForMerge(twoTransactions[0], twoTransactions[1]),
    );
  }, [twoTransactions]);

  const canBeSkipped = useMemo(() => {
    const recurringSchedules = selectedSchedules.filter(s => {
      const { date: dateCond } = extractScheduleConds(s._conditions);
      return scheduleIsRecurring(dateCond);
    });

    return recurringSchedules.length === selectedSchedules.length;
  }, [selectedSchedules]);

  const canBeCompleted = useMemo(() => {
    const singleSchedules = selectedSchedules.filter(s => {
      const { date: dateCond } = extractScheduleConds(s._conditions);
      return !scheduleIsRecurring(dateCond);
    });

    return singleSchedules.length === selectedSchedules.length;
  }, [selectedSchedules]);

  const canMakeAsSplitTransaction = useMemo(() => {
    if (selectedIds.length <= 1 || types.preview) {
      return false;
    }

    const transactions = selectedIds.map(id => getTransaction(id));
    const [firstTransaction] = transactions;

    const areAllSameDateAndAccount = transactions.every(
      tx =>
        tx &&
        tx.date === firstTransaction?.date &&
        tx.account === firstTransaction?.account,
    );
    const areNoSplitTransactions = transactions.every(
      tx => tx && !tx.is_parent && !tx.is_child,
    );
    const areNoReconciledTransactions = transactions.every(
      tx => tx && !tx.reconciled,
    );

    return (
      areAllSameDateAndAccount &&
      areNoSplitTransactions &&
      areNoReconciledTransactions
    );
  }, [selectedIds, types, getTransaction]);

  const canUnsplitTransactions = useMemo(() => {
    if (selectedIds.length === 0 || types.preview) {
      return false;
    }

    const transactions = selectedIds.map(id => getTransaction(id));

    const areNoReconciledTransactions = transactions.every(
      tx => tx && !tx.reconciled,
    );
    const areAllSplitTransactions = transactions.every(
      tx => tx && (tx.is_parent || tx.is_child),
    );
    return areNoReconciledTransactions && areAllSplitTransactions;
  }, [selectedIds, types, getTransaction]);

  function onViewSchedule() {
    const firstId = selectedIds[0];
    let scheduleId;
    if (isPreviewId(firstId)) {
      const parts = firstId.split('/');
      scheduleId = parts[1];
    } else {
      const trans = getTransaction(firstId);
      scheduleId = trans && trans.schedule;
    }

    if (scheduleId) {
      dispatch(
        pushModal({
          modal: { name: 'schedule-edit', options: { id: scheduleId } },
        }),
      );
    }
  }

  const hotKeyOptions = {
    enabled: types.trans,
    scopes: ['app'],
  };
  useHotkeys('f', () => onShow(selectedIds), hotKeyOptions, [
    onShow,
    selectedIds,
  ]);
  useHotkeys('u', () => onDuplicate(selectedIds), hotKeyOptions, [
    onDuplicate,
    selectedIds,
  ]);
  useHotkeys('d', () => onDelete(selectedIds), hotKeyOptions, [
    onDelete,
    selectedIds,
  ]);
  useHotkeys('e', () => onEdit('date', selectedIds), hotKeyOptions, [
    onEdit,
    selectedIds,
  ]);
  useHotkeys('a', () => onEdit('account', selectedIds), hotKeyOptions, [
    onEdit,
    selectedIds,
  ]);
  useHotkeys('p', () => onEdit('payee', selectedIds), hotKeyOptions, [
    onEdit,
    selectedIds,
  ]);
  useHotkeys('n', () => onEdit('notes', selectedIds), hotKeyOptions, [
    onEdit,
    selectedIds,
  ]);
  useHotkeys('c', () => onEdit('category', selectedIds), hotKeyOptions, [
    onEdit,
    selectedIds,
  ]);
  useHotkeys('l', () => onEdit('cleared', selectedIds), hotKeyOptions, [
    onEdit,
    selectedIds,
  ]);
  useHotkeys(
    's',
    () =>
      !types.trans || linked ? onViewSchedule() : onLinkSchedule(selectedIds),
    {
      enabled: selectedIds.length > 0,
      scopes: ['app'],
    },
    [onLinkSchedule, onViewSchedule, linked, selectedIds],
  );
  // edit amount (only if we're not in a merge context)
  useHotkeys(
    'm',
    () => !canMerge && onEdit('amount', selectedIds),
    hotKeyOptions,
    [onEdit, selectedIds],
  );
  // merge
  useHotkeys(
    'g',
    () => canMerge && onMergeTransactions(selectedIds),
    hotKeyOptions,
    [onMergeTransactions, selectedIds],
  );
  // make transfer
  useHotkeys(
    'r',
    () => showMakeTransfer && canBeTransfer && onSetTransfer(selectedIds),
    hotKeyOptions,
    [onSetTransfer, selectedIds, showMakeTransfer, canBeTransfer],
  );

  return (
    <>
      <SelectedItemsButton
        id="transactions"
        name={count =>
          count === 1
            ? t('1 transaction')
            : t('{{count}} transactions', { count })
        }
        isBar={isBar}
        barRef={barRef}
        quickActions={[
          ...(types.trans
            ? [{ name: 'category' as const, text: t('Categorize') }]
            : []),
          ...(isBar && payInNCandidate
            ? [{ name: 'pay-in-n' as const, text: t('Pay in N') }]
            : []),
          ...(isBar && refundCandidate
            ? [{ name: 'refund' as const, text: t('Refund') }]
            : []),
        ]}
        // @ts-expect-error fix me
        items={[
          ...(!types.trans
            ? [
                isBar &&
                  selectedIds.length === 1 &&
                  ({
                    name: 'bill-paid',
                    text: t('Already paid'),
                  } as const),
                {
                  name: 'view-schedule',
                  text: t('See the bill'),
                  key: 'S',
                } as const,
                {
                  name: 'post-transaction',
                  text: t('Enter on its due date'),
                } as const,
                {
                  name: 'post-transaction-today',
                  text: t('Enter now'),
                } as const,
                canBeSkipped &&
                  ({
                    name: 'skip',
                    text: t('Skip next'),
                  } as const),
                canBeCompleted &&
                  ({ name: 'complete', text: t('Mark as completed') } as const),
              ]
            : [
                ...(isBar && splitOwedCandidate
                  ? [
                      {
                        name: 'split-owed',
                        text: t('Split off what others owe'),
                      } as const,
                    ]
                  : []),
                {
                  name: 'show',
                  text:
                    selectedIds.length === 1
                      ? t('Show only this one')
                      : t('Show only these'),
                  key: 'F',
                } as const,
                {
                  name: 'duplicate',
                  text: t('Duplicate'),
                  key: 'U',
                  disabled: ambiguousDuplication,
                } as const,
                { name: 'delete', text: t('Delete'), key: 'D' } as const,
                ...(linked
                  ? [
                      {
                        name: 'view-schedule',
                        text: t('See the bill'),
                        key: 'S',
                        disabled: selectedIds.length > 1,
                      } as const,
                      {
                        name: 'unlink-schedule',
                        text: t('Take out of its bill'),
                      } as const,
                    ]
                  : [
                      {
                        name: 'link-schedule',
                        text: t('Link to a bill'),
                        key: 'S',
                      } as const,
                      {
                        name: 'create-rule',
                        text: t('Create rule'),
                      } as const,
                      {
                        name: 'run-rules',
                        text: t('Run rules'),
                      } as const,
                    ]),

                ...(showMakeTransfer
                  ? [
                      {
                        name: 'set-transfer',
                        text: t('Make transfer'),
                        key: 'R',
                        disabled: !canBeTransfer,
                      } as const,
                    ]
                  : []),
                ...(canMakeAsSplitTransaction
                  ? [
                      {
                        name: 'make-as-split-transaction',
                        text: t('Make as split transaction'),
                      } as const,
                    ]
                  : []),
                ...(canUnsplitTransactions
                  ? [
                      {
                        name: 'unsplit-transactions',
                        text:
                          selectedIds.length === 1
                            ? t('Unsplit transaction')
                            : t('Unsplit {{count}} transactions', {
                                count: selectedIds.length,
                              }),
                      } as const,
                    ]
                  : []),
                ...(canMerge
                  ? [
                      {
                        name: 'merge-transactions',
                        text: t('Merge'),
                        key: 'G',
                      } as const,
                    ]
                  : []),
                Menu.line,
                { type: Menu.label, name: t('Edit field'), text: '' } as const,
                { name: 'date', text: t('Date'), key: 'E' } as const,
                { name: 'account', text: t('Account'), key: 'A' } as const,
                { name: 'payee', text: t('Payee'), key: 'P' } as const,
                { name: 'notes', text: t('Memo'), key: 'N' } as const,
                { name: 'category', text: t('Category'), key: 'C' } as const,
                { name: 'amount', text: t('Amount'), key: 'M' } as const,
                { name: 'cleared', text: t('Cleared'), key: 'L' } as const,
              ]),
        ]}
        onSelect={name => {
          switch (name) {
            case 'pay-in-n':
              setPayInNPayments(payInNCandidate);
              break;
            case 'refund':
              setRefundId(refundCandidate?.id ?? null);
              break;
            case 'bill-paid':
              setPaidBillId(scheduleIds[0] ?? null);
              break;
            case 'split-owed':
              setSplitOwed(splitOwedCandidate);
              break;
            case 'show':
              onShow(selectedIds);
              break;
            case 'duplicate':
              onDuplicate(selectedIds);
              break;
            case 'delete':
              onDelete(selectedIds);
              break;
            case 'make-as-split-transaction':
              onMakeAsSplitTransaction(selectedIds);
              break;
            case 'unsplit-transactions':
              onMakeAsNonSplitTransactions(selectedIds);
              break;
            case 'merge-transactions':
              onMergeTransactions(selectedIds);
              break;
            case 'post-transaction':
            case 'post-transaction-today':
            case 'skip':
            case 'complete':
              onScheduleAction(name, selectedIds);
              break;
            case 'view-schedule':
              onViewSchedule();
              break;
            case 'link-schedule':
              onLinkSchedule(selectedIds);
              break;
            case 'unlink-schedule':
              onUnlinkSchedule(selectedIds);
              break;
            case 'create-rule':
              onCreateRule(selectedIds);
              break;
            case 'run-rules':
              onRunRules(selectedIds);
              break;
            case 'set-transfer':
              onSetTransfer(selectedIds);
              break;
            default:
              // @ts-expect-error fix me
              onEdit(name, selectedIds);
          }
        }}
      />
      {paidBillId && (
        <BillPaymentsPopover
          billId={paidBillId}
          triggerRef={barRef}
          onClose={() => {
            setPaidBillId(null);
            dispatchSelected({ type: 'select-none' });
          }}
        />
      )}
      {payInNPayments && (
        <PayInNPopover
          triggerRef={barRef}
          placement="top"
          isOpen
          onOpenChange={isOpen => {
            if (!isOpen) setPayInNPayments(null);
          }}
          payments={payInNPayments}
          onCreated={() => dispatchSelected({ type: 'select-none' })}
        />
      )}
      {splitOwed && (
        <SplitOwedPopover
          triggerRef={barRef}
          isOpen
          onOpenChange={isOpen => {
            if (!isOpen) setSplitOwed(null);
          }}
          transaction={splitOwed}
          onDone={() => dispatchSelected({ type: 'select-none' })}
        />
      )}
      {refundId && (
        <RefundPopover
          triggerRef={barRef}
          placement="top"
          isOpen
          onOpenChange={isOpen => {
            if (!isOpen) setRefundId(null);
          }}
          transactionId={refundId}
        />
      )}
    </>
  );
}
