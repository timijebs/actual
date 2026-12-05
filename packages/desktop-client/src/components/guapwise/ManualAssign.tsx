import { useState } from 'react';
import type { FormEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useBudgetActions } from '#budget';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';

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
  const { data: categories } = useCategories();
  const isOver = toBudget < 0;
  const [amountText, setAmountText] = useState(() =>
    format.forEdit(Math.abs(toBudget)),
  );
  const [categoryId, setCategoryId] = useState(defaultCategoryId ?? '');

  const groups = (categories?.grouped ?? []).filter(
    group => !group.is_income && !group.hidden,
  );
  const amount = format.fromEdit(amountText, 0) ?? 0;
  const canSubmit = amount > 0 && categoryId !== '';

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    applyBudgetAction.mutate(
      isOver
        ? {
            month,
            type: 'cover-overbudgeted',
            args: {
              category: categoryId,
              amount,
              currencyCode: format.currency.code,
            },
          }
        : {
            month,
            type: 'transfer-available',
            args: { category: categoryId, amount },
          },
    );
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
        <select
          value={categoryId}
          onChange={event => setCategoryId(event.target.value)}
          className={inputClass}
        >
          <option value="" disabled>
            <Trans>Choose a category</Trans>
          </option>
          {groups.map(group => (
            <optgroup key={group.id} label={group.name}>
              {(group.categories ?? [])
                .filter(category => !category.hidden)
                .map(category => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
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
