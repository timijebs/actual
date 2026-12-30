import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';

import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { SheetNameProvider, useMonthSheet } from '#hooks/useSheetName';
import { envelopeBudget } from '#spreadsheet/bindings';

import { inputClass } from './TargetEditor';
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
}: CategorySelectProps) {
  const { data: categories } = useCategories();
  const groups = (categories?.grouped ?? [])
    .filter(group => !group.is_income && !group.hidden)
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
      <option value="" disabled>
        <Trans>Choose a category</Trans>
      </option>
      {hasReadyToAssign && <ReadyToAssignOption />}
      {groups.map(group => (
        <optgroup key={group.id} label={group.name}>
          {group.categories.map(category => (
            <CategoryOption
              key={category.id}
              id={category.id}
              name={category.name}
            />
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/** Each choice shows what the category has available, like YNAB's picker. */
function CategoryOption({ id, name }: { id: string; name: string }) {
  const format = useFormat();
  const balance = useEnvelopeSheetValue(envelopeBudget.catBalance(id)) ?? 0;
  return (
    <option value={id}>{`${name}   ${format(balance, 'financial')}`}</option>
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
