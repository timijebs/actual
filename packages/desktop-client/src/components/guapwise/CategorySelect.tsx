import { useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';

import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { SheetNameProvider, useMonthSheet } from '#hooks/useSheetName';
import { envelopeBudget } from '#spreadsheet/bindings';

import { inputClass } from './TargetEditor';
import { isUnassignedCategory } from './unassignedCategory';
import { useUnassigned } from './useUnassigned';

/** The special choice that sends money back to Ready to Assign. */
export const READY_TO_ASSIGN = 'to-budget';

type CategorySelectProps = {
  value: string;
  onChange: (categoryId: string) => void;
  /** A category to leave out, such as the one money is moving from. */
  excludeId?: string;
  /** Offer "Ready to Assign" as a choice at the top. */
  hasReadyToAssign?: boolean;
  /** Offer the income categories too. */
  hasIncome?: boolean;
  /** Allows no category, and what to call that. */
  noneLabel?: string;
};

/**
 * A plain picker of the budget's visible categories, grouped like the Plan.
 * The balances are those of the month around it; outside the Budget screen
 * there is none, so there it shows this month's.
 */
export function CategorySelect(props: CategorySelectProps) {
  const month = useMonthSheet();
  return (
    <SheetNameProvider
      name={month ?? monthUtils.sheetForMonth(monthUtils.currentMonth())}
    >
      <CategoryOptions {...props} />
    </SheetNameProvider>
  );
}

function CategoryOptions({
  value,
  onChange,
  excludeId,
  hasReadyToAssign,
  hasIncome = false,
  noneLabel,
}: CategorySelectProps) {
  const { t } = useTranslation();
  const { data: categories } = useCategories();
  const groups = (categories?.grouped ?? [])
    .filter(group => (hasIncome || !group.is_income) && !group.hidden)
    .map(group => ({
      ...group,
      categories: (group.categories ?? []).filter(
        category => !category.hidden && category.id !== excludeId,
      ),
    }))
    // A group with nothing to pick would only be an empty heading.
    .filter(group => group.categories.length > 0);

  return (
    <select
      value={value}
      onChange={event => onChange(event.target.value)}
      className={inputClass}
    >
      <option value="" disabled={noneLabel == null}>
        {noneLabel ?? t('Choose a category')}
      </option>
      {hasReadyToAssign && <ReadyToAssignOption />}
      {groups.map(group => (
        <optgroup key={group.id} label={group.name}>
          {group.categories.map(category => (
            <CategoryOption
              key={category.id}
              id={category.id}
              name={
                isUnassignedCategory(category) ? t('Unassigned') : category.name
              }
              hasBalance={!category.is_income}
            />
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/** Each choice shows what the category has available. */
function CategoryOption({
  id,
  name,
  hasBalance,
}: {
  id: string;
  name: string;
  hasBalance: boolean;
}) {
  const format = useFormat();
  const balance = useEnvelopeSheetValue(envelopeBudget.catBalance(id)) ?? 0;
  return (
    <option value={id}>
      {hasBalance ? `${name}   ${format(balance, 'financial')}` : name}
    </option>
  );
}

function ReadyToAssignOption() {
  const { t } = useTranslation();
  const format = useFormat();
  const toBudget = useUnassigned() ?? 0;
  return (
    <option value={READY_TO_ASSIGN}>
      {t('Unassigned   {{amount}}', {
        amount: format(toBudget, 'financial'),
      })}
    </option>
  );
}
