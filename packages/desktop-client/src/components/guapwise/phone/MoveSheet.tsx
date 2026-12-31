import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import type { CategoryEntity } from '@actual-app/core/types/models';

import { useBudgetActions } from '#budget';
import { READY_TO_ASSIGN } from '#components/guapwise/CategorySelect';
import { splitEmoji } from '#components/guapwise/planUtils';
import { gw } from '#components/guapwise/tokens';
import { useUnassigned } from '#components/guapwise/useUnassigned';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useUndo } from '#hooks/useUndo';

import { CategoryList } from './CategoryList';
import type { CategoryListGroup } from './CategoryList';
import { PhoneIcon } from './icons';
import { Keypad, KeypadAmount, useKeypadDecimals } from './Keypad';
import { startSum, sumValue } from './keypadSum';
import { PhoneSheet } from './PhoneSheet';
import {
  Money,
  PhoneCard,
  phoneRowClass,
  pressable,
  RowText,
  RowTile,
  WideButton,
} from './ui';
import { useBudgetNumbers } from './useBudgetNumbers';
import type { CategoryMonth } from './useBudgetNumbers';

/**
 * Money from one place to another in two taps: the amount is already filled
 * in (all that is left, or the whole gap), so only the category is to pick.
 */
export function MoveSheet({
  categoryId,
  month,
}: {
  /** Null takes back what was assigned beyond the money there is. */
  categoryId: string | null;
  month: string;
}) {
  const { t } = useTranslation();
  const { data } = useCategories();
  const category = data?.list.find(each => each.id === categoryId) ?? null;
  const groups = (data?.grouped ?? []).filter(group => !group.is_income);
  const others = groups.flatMap(group => group.categories ?? []);
  const months = useBudgetNumbers(month, others);
  const unassignedNow = useUnassigned();
  const unassigned = unassignedNow ?? 0;
  const own = categoryId ? months.get(categoryId) : undefined;
  const balance = categoryId ? (own?.numbers.balance ?? 0) : unassigned;
  const name = category ? splitEmoji(category.name).label : '';
  const title =
    categoryId == null
      ? t('Take back what is too much')
      : balance < 0
        ? t('Cover {{name}}', { name })
        : t('Move from {{name}}', { name });

  return (
    <PhoneSheet name="guapwise-phone-move" title={title} isTall>
      {({ close }) =>
        data && unassignedNow != null && (categoryId == null || own) ? (
          <MoveForm
            category={category}
            month={month}
            balance={balance}
            unassigned={unassigned}
            groups={groups.map(group => ({
              id: group.id,
              name: group.name,
              categories: (group.categories ?? []).filter(
                each => each.id !== categoryId && !each.hidden,
              ),
            }))}
            months={months}
            onClose={close}
          />
        ) : null
      }
    </PhoneSheet>
  );
}

function MoveForm({
  category,
  month,
  balance,
  unassigned,
  groups,
  months,
  onClose,
}: {
  category: CategoryEntity | null;
  month: string;
  balance: number;
  unassigned: number;
  groups: CategoryListGroup[];
  months: Map<string, CategoryMonth>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const { places } = useKeypadDecimals();
  const { showUndoNotification } = useUndo();
  const applyBudgetAction = useBudgetActions();
  // The gap or the money there was when the sheet opened
  const [isCover] = useState(balance < 0);
  const [sum, setSum] = useState(() => startSum(Math.abs(balance)));
  const [isTyping, setIsTyping] = useState(!isCover && balance === 0);
  const amount = Math.max(0, sumValue(sum, places));
  const money = format(amount, 'financial');

  const pick = (otherId: string, otherName: string) => {
    // Unassigned isn't a category: money from or to it is simply assigning
    // more or less, the same as on the laptop
    const assign = (id: string, change: number) =>
      applyBudgetAction.mutate({
        month,
        type: 'budget-amount',
        args: {
          category: id,
          amount: (months.get(id)?.numbers.budgeted ?? 0) + change,
        },
      });
    if (category == null) {
      assign(otherId, -amount);
    } else if (isCover && otherId === READY_TO_ASSIGN) {
      assign(category.id, amount);
    } else {
      applyBudgetAction.mutate({
        month,
        type: 'transfer-category',
        args: {
          amount,
          from: isCover ? otherId : category.id,
          to: isCover ? category.id : otherId,
          currencyCode: format.currency.code,
        },
      });
    }
    showUndoNotification({
      message: isCover
        ? t('{{amount}} taken from {{name}}.', {
            amount: money,
            name: otherName,
          })
        : t('{{amount}} moved to {{name}}.', {
            amount: money,
            name: otherName,
          }),
    });
    onClose();
  };

  if (isTyping) {
    return (
      <>
        <div style={{ flex: 1 }} />
        <div style={{ padding: '12px 0' }}>
          <KeypadAmount sum={sum} colour={gw.gold} />
        </div>
        <Keypad
          sum={sum}
          onChange={setSum}
          onEnter={() => amount > 0 && setIsTyping(false)}
        >
          <WideButton
            isPrimary
            disabled={amount <= 0}
            onClick={() => setIsTyping(false)}
          >
            {isCover ? (
              <Trans>Choose from where</Trans>
            ) : (
              <Trans>Choose where to</Trans>
            )}
          </WideButton>
        </Keypad>
      </>
    );
  }

  // To take money, start with where there is some
  const shown = groups
    .map(group => ({
      ...group,
      categories: isCover
        ? group.categories
            .filter(each => (months.get(each.id)?.numbers.balance ?? 0) > 0)
            .sort(
              (a, b) =>
                (months.get(b.id)?.numbers.balance ?? 0) -
                (months.get(a.id)?.numbers.balance ?? 0),
            )
        : group.categories,
    }))
    .filter(group => group.categories.length > 0);
  const canUseUnassigned = category != null && (!isCover || unassigned > 0);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsTyping(true)}
        className={pressable}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          padding: '6px 0',
          color: gw.muted,
        }}
      >
        <Money size={36} weight={700} colour={gw.gold}>
          {money}
        </Money>
        <PhoneIcon name="pencil" size={18} />
        <span style={srOnly}>
          <Trans>Change the amount</Trans>
        </span>
      </button>
      <div style={{ textAlign: 'center', color: gw.muted, fontSize: 14 }}>
        {isCover ? (
          <Trans>Tap where the money should come from.</Trans>
        ) : (
          <Trans>Tap where the money should go.</Trans>
        )}
      </div>

      <div
        data-guide="move-form"
        style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        {canUseUnassigned && (
          <PhoneCard>
            <button
              type="button"
              onClick={() => pick(READY_TO_ASSIGN, t('Unassigned'))}
              className={`${pressable} ${phoneRowClass}`}
            >
              <RowTile icon="bolt" colour={gw.green} />
              <RowText title={t('Unassigned')} />
              <Money colour={unassigned < 0 ? gw.red : gw.green}>
                {format(unassigned, 'financial')}
              </Money>
            </button>
          </PhoneCard>
        )}
        {shown.length === 0 && !canUseUnassigned && (
          <p style={{ margin: 0, textAlign: 'center', color: gw.muted }}>
            <Trans>No category has money left this month.</Trans>
          </p>
        )}
        <CategoryList
          groups={shown}
          months={months}
          onPick={each => pick(each.id, splitEmoji(each.name).label)}
        />
      </div>
    </>
  );
}

const srOnly = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
} as const;
