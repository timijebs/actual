import React from 'react';
import { mergeProps } from 'react-aria';
import type { ListBoxItemRenderProps } from 'react-aria-components';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import {
  SvgCheckCircle1,
  SvgLockClosed,
} from '@actual-app/components/icons/v2';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { isPreviewId } from '@actual-app/core/shared/transactions';
import type { IntegerAmount } from '@actual-app/core/shared/util';
import type { TransactionEntity } from '@actual-app/core/types/models';
import {
  PressResponder,
  useLongPress,
  usePress,
} from '@react-aria/interactions';

import { PhoneIcon } from '#components/guapwise/phone/icons';
import { Money, PAGE_SIDE, RowTile } from '#components/guapwise/phone/ui';
import { splitEmoji } from '#components/guapwise/planUtils';
import { gw } from '#components/guapwise/tokens';
import { formatIn, useFx } from '#components/guapwise/useCurrency';
import { useAccount } from '#hooks/useAccount';
import { useCachedSchedules } from '#hooks/useCachedSchedules';
import { useCategories } from '#hooks/useCategories';
import { useDisplayPayee } from '#hooks/useDisplayPayee';
import { useFormat } from '#hooks/useFormat';
import { usePayee } from '#hooks/usePayee';
import { NotesTagFormatter } from '#notes/NotesTagFormatter';
import { useSelector } from '#redux';
import { getShownScheduleName } from '#util/schedule-names';

import { Status } from './TransactionEdit';

export const ROW_HEIGHT = 68;

type TransactionListItemProps = ListBoxItemRenderProps & {
  transaction?: TransactionEntity;
  /** Several accounts are listed, so the row says which one it is in. */
  showAccount?: boolean;
  /** First or last of its day, for the round corners of the day's card. */
  isFirst?: boolean;
  isLast?: boolean;
  showRunningBalance?: boolean;
  runningBalance?: IntegerAmount;
  isReconciling?: boolean;
  onPress: (transaction: TransactionEntity) => void;
  onLongPress: (transaction: TransactionEntity) => void;
  onToggleCleared?: (transaction: TransactionEntity) => void;
};

export function TransactionListItem({
  showRunningBalance,
  runningBalance,
  isReconciling = false,
  onPress,
  onLongPress,
  onToggleCleared,
  transaction,
  showAccount = false,
  isFirst = false,
  isLast = false,
  ...itemProps
}: TransactionListItemProps) {
  const { t } = useTranslation();
  const { data: { list: categories } = { list: [] } } = useCategories();

  const { data: payee } = usePayee(transaction?.payee);
  const displayPayee = useDisplayPayee({ transaction });

  const account = useAccount(transaction?.account || '');
  const currencyCode = useFx().currencyOf(transaction?.account)?.code;
  const transferAccount = useAccount(payee?.transfer_acct || '');
  const format = useFormat();
  const isPreview = isPreviewId(transaction?.id || '');
  const { schedules = [] } = useCachedSchedules();

  const newTransactions = useSelector(
    state => state.transactions.newTransactions,
  );

  const { longPressProps } = useLongPress({
    accessibilityDescription: 'Long press to select multiple transactions',
    onLongPress: () => {
      if (isPreview) {
        return;
      }

      onLongPress(transaction!);
    },
  });

  const { pressProps } = usePress({
    onPress: () => {
      onPress(transaction!);
    },
  });

  if (!transaction) {
    return null;
  }

  const {
    id,
    amount,
    category: categoryId,
    cleared: isCleared,
    reconciled: isReconciled,
    is_parent: isParent,
    is_child: isChild,
    notes,
    forceUpcoming,
    schedule: scheduleId,
  } = transaction;

  const schedule = scheduleId
    ? schedules.find(s => s.id === scheduleId)
    : undefined;
  const displayedNotes =
    notes || (isPreview ? getShownScheduleName(schedule?.name) : undefined);

  const previewStatus = forceUpcoming ? 'upcoming' : categoryId;

  const isAdded = newTransactions.includes(id);
  const category = categories.find(each => each.id === categoryId);
  const { emoji, label: categoryName } = splitEmoji(category?.name ?? '');
  const isTransfer = transferAccount && !transferAccount.offbudget;
  const specialCategory = account?.offbudget
    ? null
    : isTransfer
      ? t('Transfer')
      : isParent
        ? t('Split')
        : null;
  // Only a payment inside the budget needs a category
  const needsCategory =
    !isPreview && !account?.offbudget && !isTransfer && !isParent && !category;

  const tile = isTransfer
    ? ({ icon: 'swap', colour: gw.lilac } as const)
    : isPreview
      ? ({ icon: 'calendar', colour: gw.lilac } as const)
      : isParent
        ? ({ icon: 'split', colour: gw.lilac } as const)
        : emoji
          ? { emoji }
          : needsCategory
            ? ({ icon: 'tag', colour: gw.gold } as const)
            : category?.is_income
              ? ({ icon: 'income', colour: gw.green } as const)
              : category
                ? {
                    emoji: categoryName.slice(0, 1).toUpperCase(),
                    colour: gw.muted,
                  }
                : ({
                    icon: amount > 0 ? 'income' : 'card',
                    colour: gw.muted,
                  } as const);

  const details = [
    specialCategory ?? (categoryName || null),
    showAccount ? account?.name : null,
  ].filter(Boolean);
  const formatAmount = (value: number) =>
    currencyCode ? formatIn(value, currencyCode) : format(value, 'financial');
  const background = itemProps.isSelected
    ? gw.goldSoft
    : isPreview
      ? gw.scheduledRow
      : gw.surface;

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'stretch',
        height: ROW_HEIGHT,
        margin: `0 ${PAGE_SIDE}px`,
        overflow: 'hidden',
        backgroundColor: background,
        borderRadius: `${isFirst ? 20 : 0}px ${isFirst ? 20 : 0}px ${isLast ? 20 : 0}px ${isLast ? 20 : 0}px`,
        ...(!isLast && { boxShadow: `inset 0 -1px 0 ${gw.surfaceRaised}` }),
        fontFamily: gw.font,
      }}
    >
      <PressResponder {...mergeProps(pressProps, longPressProps)}>
        <Button
          {...itemProps}
          style={{
            userSelect: 'none',
            height: '100%',
            flex: 1,
            minWidth: 0,
            padding: isReconciling ? '0 0 0 14px' : '0 14px',
            borderRadius: 0,
            borderWidth: 0,
            backgroundColor: 'transparent',
            color: gw.text,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              flex: 1,
              minWidth: 0,
              alignItems: 'center',
              gap: 12,
              textAlign: 'left',
            }}
          >
            {itemProps.isSelected ? (
              <span style={{ width: 40, flexShrink: 0 }}>
                <span
                  style={{
                    display: 'grid',
                    placeItems: 'center',
                    width: 40,
                    height: 40,
                    borderRadius: 14,
                    background: gw.gold,
                    color: gw.onGold,
                  }}
                >
                  <PhoneIcon name="check" size={20} weight={2.6} />
                </span>
              </span>
            ) : (
              <RowTile size={40} {...tile} />
            )}
            <span style={{ flex: 1, minWidth: 0 }}>
              <span
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 16,
                  fontWeight: isAdded ? 700 : 500,
                  color: displayPayee || isPreview ? gw.text : gw.muted,
                }}
              >
                {!isPreview && <ScheduleMark transaction={transaction} />}
                <span style={oneLine}>{displayPayee || t('(No payee)')}</span>
              </span>
              <span
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  marginTop: 3,
                  fontSize: 13,
                  color: gw.muted,
                }}
              >
                {isPreview ? (
                  <Status
                    status={previewStatus}
                    isSplit={isParent || isChild}
                  />
                ) : (
                  !isReconciling && (
                    <span style={{ display: 'flex', flexShrink: 0 }}>
                      <ClearedStatusIcon
                        isReconciled={isReconciled}
                        isCleared={isCleared}
                      />
                    </span>
                  )
                )}
                {isChild && !isPreview && (
                  <span style={{ color: gw.lilac }}>
                    <PhoneIcon name="split" size={13} />
                  </span>
                )}
                <span style={oneLine}>
                  {needsCategory ? (
                    <span style={{ color: gw.gold, fontWeight: 600 }}>
                      <Trans>Choose a category</Trans>
                    </span>
                  ) : null}
                  {needsCategory && details.length > 0 ? ' · ' : null}
                  {!isPreview || showAccount ? details.join(' · ') : null}
                  {displayedNotes && (
                    <>
                      {(details.length > 0 && !isPreview) || needsCategory
                        ? ' · '
                        : null}
                      <NotesTagFormatter notes={displayedNotes} />
                    </>
                  )}
                </span>
              </span>
            </span>
            <span style={{ flexShrink: 0, textAlign: 'right' }}>
              <Money
                size={16}
                colour={isPreview ? gw.muted : amount > 0 ? gw.green : gw.text}
              >
                {formatAmount(amount)}
              </Money>
              {showRunningBalance && runningBalance !== undefined && (
                <span style={{ display: 'block', marginTop: 2 }}>
                  <Money
                    size={12.5}
                    weight={400}
                    colour={runningBalance < 0 ? gw.red : gw.muted}
                  >
                    {formatAmount(runningBalance)}
                  </Money>
                </span>
              )}
            </span>
          </View>
        </Button>
      </PressResponder>
      {isReconciling &&
        !isPreview &&
        (isChild ? (
          <View
            style={{
              width: 48,
              flexShrink: 0,
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <ClearedStatusIcon
              isReconciled={isReconciled}
              isCleared={isCleared}
            />
          </View>
        ) : (
          <Button
            variant="bare"
            aria-label={
              isReconciled
                ? t('Unlock reconciled transaction')
                : isCleared
                  ? t('Unclear transaction')
                  : t('Clear transaction')
            }
            style={{
              width: 48,
              height: '100%',
              flexShrink: 0,
              borderRadius: 0,
            }}
            onPress={() => onToggleCleared?.(transaction)}
          >
            <ClearedStatusIcon
              isReconciled={isReconciled}
              isCleared={isCleared}
            />
          </Button>
        ))}
    </View>
  );
}

const oneLine = {
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} as const;

type ClearedStatusIconProps = {
  isReconciled?: boolean;
  isCleared?: boolean;
};

function ClearedStatusIcon({
  isReconciled,
  isCleared,
}: ClearedStatusIconProps) {
  return isReconciled ? (
    <SvgLockClosed
      style={{
        width: 13,
        height: 13,
        color: theme.noticeTextLight,
      }}
    />
  ) : (
    <SvgCheckCircle1
      style={{
        width: 13,
        height: 13,
        color: isCleared ? theme.noticeTextLight : theme.pageTextSubdued,
      }}
    />
  );
}

/** A small sign that a payment belongs to a bill or a repeat. */
function ScheduleMark({ transaction }: { transaction: TransactionEntity }) {
  const { schedule: scheduleId } = transaction;
  const { isLoading: isSchedulesLoading, schedules = [] } =
    useCachedSchedules();
  const schedule = schedules.find(s => s.id === scheduleId);
  const isScheduleRecurring =
    schedule &&
    schedule._date &&
    typeof schedule._date === 'object' &&
    !!schedule._date.frequency;

  if (isSchedulesLoading) {
    return null;
  }

  return (
    schedule && (
      <span style={{ flexShrink: 0, color: gw.lilac }}>
        <PhoneIcon
          name={isScheduleRecurring ? 'repeat' : 'calendar'}
          size={14}
        />
      </span>
    )
  );
}
