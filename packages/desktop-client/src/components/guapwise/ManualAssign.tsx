import { useState } from 'react';
import type { FormEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useBudgetActions } from '#budget';
import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { useFormat } from '#hooks/useFormat';
import { envelopeBudget } from '#spreadsheet/bindings';

import { CategorySelect } from './CategorySelect';
import { EditorButton, Field, inputClass } from './TargetEditor';

type ManualAssignProps = {
  month: string;
  /** Ready to Assign, in integer cents. Below zero means assigned too much. */
  toBudget: number;
  /** The category picked on the Plan, offered first. */
  defaultCategoryId?: string;
  onDone: () => void;
};

/**
 * YNAB's "Manually" tab: move an amount from Ready to Assign into one
 * category, or, when too much is assigned, take it back from one.
 */
export function ManualAssign({
  month,
  toBudget,
  defaultCategoryId,
  onDone,
}: ManualAssignProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const applyBudgetAction = useBudgetActions();
  const isOver = toBudget < 0;
  const [amountText, setAmountText] = useState(() =>
    format.forEdit(Math.abs(toBudget)),
  );
  const [categoryId, setCategoryId] = useState(defaultCategoryId ?? '');
  const budgeted =
    useEnvelopeSheetValue(envelopeBudget.catBudgeted(categoryId)) ?? 0;

  const amount = format.fromEdit(amountText, 0) ?? 0;
  const canSubmit = amount > 0 && categoryId !== '';

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    // Like YNAB, this simply changes what the category has assigned, so
    // Ready to Assign (one number for the whole budget) moves to match.
    applyBudgetAction.mutate({
      month,
      type: 'budget-amount',
      args: {
        category: categoryId,
        amount: isOver ? budgeted - amount : budgeted + amount,
      },
    });
    onDone();
  };

  return (
    <form
      onSubmit={onSubmit}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <Field label={isOver ? t('Take back:') : t('Assign:')}>
        <input
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just opened this tab
          autoFocus
          inputMode="decimal"
          value={amountText}
          onChange={event => setAmountText(event.target.value)}
          onFocus={event => event.target.select()}
          className={inputClass}
        />
      </Field>
      <Field label={isOver ? t('From:') : t('To:')}>
        <CategorySelect value={categoryId} onChange={setCategoryId} />
      </Field>
      <div style={{ display: 'flex', gap: 8 }}>
        <EditorButton onPress={onDone}>
          <Trans>Cancel</Trans>
        </EditorButton>
        <EditorButton isPrimary isDisabled={!canSubmit} type="submit">
          {isOver ? <Trans>Take back</Trans> : <Trans>Assign</Trans>}
        </EditorButton>
      </div>
    </form>
  );
}
