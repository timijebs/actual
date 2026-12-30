import { useState } from 'react';
import type { FormEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useBudgetActions } from '#budget';
import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { useFormat } from '#hooks/useFormat';
import { envelopeBudget } from '#spreadsheet/bindings';

import { CategorySelect, READY_TO_ASSIGN } from './CategorySelect';
import { EditorButton, Field, inputClass } from './TargetEditor';

type MoveMoneyProps = {
  month: string;
  categoryId: string;
  /** The category's available balance, in integer cents. */
  balance: number;
  onDone: () => void;
};

/**
 * YNAB's money mover, opened from a category's Available pill. With money
 * left it moves some to another category (or back to Ready to Assign);
 * when overspent it covers the gap from another category.
 */
export function MoveMoney({
  month,
  categoryId,
  balance,
  onDone,
}: MoveMoneyProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const applyBudgetAction = useBudgetActions();
  const isOverspent = balance < 0;
  const [amountText, setAmountText] = useState(() =>
    format.forEdit(Math.abs(balance)),
  );
  const [otherId, setOtherId] = useState('');
  const budgeted =
    useEnvelopeSheetValue(envelopeBudget.catBudgeted(categoryId)) ?? 0;

  const amount = format.fromEdit(amountText, 0) ?? 0;
  const canSubmit = amount > 0 && otherId !== '';

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    if (isOverspent && otherId === READY_TO_ASSIGN) {
      // Covering from Ready to Assign is assigning more to this category.
      // Like YNAB, this may push Ready to Assign below zero.
      applyBudgetAction.mutate({
        month,
        type: 'budget-amount',
        args: { category: categoryId, amount: budgeted + amount },
      });
    } else {
      applyBudgetAction.mutate({
        month,
        type: 'transfer-category',
        args: {
          amount,
          from: isOverspent ? otherId : categoryId,
          to: isOverspent ? categoryId : otherId,
          currencyCode: format.currency.code,
        },
      });
    }
    onDone();
  };

  return (
    <form
      data-guide="move-form"
      onSubmit={onSubmit}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <Field label={isOverspent ? t('Cover') : t('Move')}>
        <input
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just opened this
          autoFocus
          inputMode="decimal"
          value={amountText}
          onChange={event => setAmountText(event.target.value)}
          onFocus={event => event.target.select()}
          className={inputClass}
        />
      </Field>
      <Field label={isOverspent ? t('From') : t('To')}>
        <CategorySelect
          value={otherId}
          onChange={setOtherId}
          excludeId={categoryId}
          hasReadyToAssign
        />
      </Field>
      <div style={{ display: 'flex', gap: 8 }}>
        <EditorButton onPress={onDone}>
          <Trans>Cancel</Trans>
        </EditorButton>
        <EditorButton isPrimary isDisabled={!canSubmit} type="submit">
          <Trans>OK</Trans>
        </EditorButton>
      </div>
    </form>
  );
}
