import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useBudgetActions } from '#budget';
import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { useAutoAssignPreview } from '#components/guapwise/AutoAssign';
import { splitEmoji } from '#components/guapwise/planUtils';
import { gw } from '#components/guapwise/tokens';
import { useUnassigned } from '#components/guapwise/useUnassigned';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import type { PhoneCategoryOptions } from '#modals/modalsSlice';
import { envelopeBudget } from '#spreadsheet/bindings';

import { Keypad, KeypadAmount, useKeypadDecimals } from './Keypad';
import { startSum, sumValue } from './keypadSum';
import type { KeypadSum } from './keypadSum';
import { PhoneSheet } from './PhoneSheet';
import { chipRow, IconButton, Money, PhoneChip, WideButton } from './ui';

/**
 * What a category gets this month, typed on GuapWise's keypad. The arrows
 * and Next save it and go on to the next category, so a whole month can be
 * assigned without going back to the Budget.
 */
export function AssignSheet({
  categoryId: firstId,
  month,
  order = [firstId],
}: PhoneCategoryOptions & { order?: string[] }) {
  const { t } = useTranslation();
  const [categoryId, setCategoryId] = useState(firstId);
  const { data } = useCategories();
  const category = data?.list.find(each => each.id === categoryId);
  const at = order.indexOf(categoryId);
  if (!category) return null;

  return (
    <PhoneSheet
      name="guapwise-phone-assign"
      title={t('Assign to {{name}}', { name: category.name })}
      isTitleHidden
    >
      {({ close }) => (
        <AssignForm
          // Each category starts afresh
          key={categoryId}
          name={category.name}
          categoryId={categoryId}
          month={month}
          previousId={order[at - 1] ?? null}
          nextId={at === -1 ? null : (order[at + 1] ?? null)}
          onGoTo={setCategoryId}
          onClose={close}
        />
      )}
    </PhoneSheet>
  );
}

function AssignForm({
  name,
  categoryId,
  month,
  previousId,
  nextId,
  onGoTo,
  onClose,
}: PhoneCategoryOptions & {
  name: string;
  previousId: string | null;
  nextId: string | null;
  onGoTo: (categoryId: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const { places } = useKeypadDecimals();
  const applyBudgetAction = useBudgetActions();
  const { emoji, label } = splitEmoji(name);
  const budgeted =
    useEnvelopeSheetValue(envelopeBudget.catBudgeted(categoryId)) ?? 0;
  const balance =
    useEnvelopeSheetValue(envelopeBudget.catBalance(categoryId)) ?? 0;
  const unassigned = useUnassigned();
  const preview = useAutoAssignPreview(month, [categoryId]);
  // Until something is typed or picked, the amount is simply what it has
  const [typed, setTyped] = useState<KeypadSum | null>(null);
  const sum = typed ?? startSum(budgeted);
  const amount = sumValue(sum, places);
  const change = amount - budgeted;
  const left = unassigned == null ? null : unassigned - change;

  const save = () => {
    if (change === 0) return;
    applyBudgetAction.mutate({
      month,
      type: 'budget-amount',
      args: { category: categoryId, amount },
    });
  };
  const goTo = (id: string | null) => {
    save();
    if (id) onGoTo(id);
    else onClose();
  };

  const hasOthers = previousId != null || nextId != null;
  const need = preview?.underfunded ?? 0;
  const suggestions = [
    { label: t('Reach target'), amount: budgeted + need, show: need > 0 },
    {
      label: t('All that is left'),
      amount: budgeted + (unassigned ?? 0),
      // What it adds says more here than what it adds up to
      text: `+${format(unassigned ?? 0, 'financial')}`,
      show: (unassigned ?? 0) > 0,
    },
    {
      label: t('Last month'),
      amount: preview?.['assigned-last-month'] ?? 0,
      show: true,
    },
    {
      label: t('Usual spending'),
      amount: preview?.['average-spent'] ?? 0,
      show: true,
    },
  ].filter(each => each.show && each.amount > 0 && each.amount !== amount);

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {hasOthers && (
          <IconButton
            icon="left"
            label={t('Previous category')}
            disabled={!previousId}
            onClick={() => goTo(previousId)}
          />
        )}
        <div style={{ flex: 1, minWidth: 0, textAlign: 'center' }}>
          <div
            aria-hidden="true"
            style={{
              fontSize: 18,
              fontWeight: 600,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {emoji ? `${emoji} ${label}` : label}
          </div>
          <div style={{ marginTop: 2, fontSize: 13, color: gw.muted }}>
            <Trans>Available after this</Trans>{' '}
            <Money size={13} colour={balance + change < 0 ? gw.red : gw.muted}>
              {format(balance + change, 'financial')}
            </Money>
          </div>
        </div>
        {hasOthers && (
          <IconButton
            icon="right"
            label={t('Next category')}
            disabled={!nextId}
            onClick={() => goTo(nextId)}
          />
        )}
      </div>

      <div style={{ padding: '10px 0 0' }}>
        <KeypadAmount sum={sum} colour={typed ? gw.gold : gw.text} />
        <div
          style={{
            textAlign: 'center',
            fontSize: 14,
            color: left != null && left < 0 ? gw.red : gw.muted,
          }}
        >
          {left == null ? (
            ' '
          ) : (
            <>
              <Money size={14} colour={left < 0 ? gw.red : gw.green}>
                {format(Math.abs(left), 'financial')}
              </Money>{' '}
              {left < 0 ? (
                <Trans>more than you have</Trans>
              ) : (
                <Trans>left to assign</Trans>
              )}
            </>
          )}
        </div>
      </div>

      <div className={chipRow} style={{ minHeight: 40 }}>
        {suggestions.map(each => (
          <PhoneChip
            key={each.label}
            onClick={() => setTyped(startSum(each.amount))}
          >
            {each.label}{' '}
            <Money size={14} colour={gw.gold}>
              {each.text ?? format(each.amount, 'financial')}
            </Money>
          </PhoneChip>
        ))}
      </div>

      <Keypad sum={sum} onChange={setTyped} onEnter={() => goTo(nextId)}>
        <WideButton
          onClick={() => {
            save();
            onClose();
          }}
          isPrimary={!nextId}
          style={{ padding: 0 }}
        >
          <Trans>Save</Trans>
        </WideButton>
        {nextId && (
          <WideButton
            isPrimary
            onClick={() => goTo(nextId)}
            style={{ padding: 0 }}
          >
            <Trans>Next</Trans>
          </WideButton>
        )}
      </Keypad>
    </>
  );
}
