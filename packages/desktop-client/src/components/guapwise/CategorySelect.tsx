import { Trans } from 'react-i18next';

import { useCategories } from '#hooks/useCategories';

import { inputClass } from './TargetEditor';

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

/** A plain picker of the budget's visible categories, grouped like the Plan. */
export function CategorySelect({
  value,
  onChange,
  excludeId,
  hasReadyToAssign,
}: CategorySelectProps) {
  const { data: categories } = useCategories();
  const groups = (categories?.grouped ?? []).filter(
    group => !group.is_income && !group.hidden,
  );

  return (
    <select
      value={value}
      onChange={event => onChange(event.target.value)}
      className={inputClass}
    >
      <option value="" disabled>
        <Trans>Choose a category</Trans>
      </option>
      {hasReadyToAssign && (
        <option value={READY_TO_ASSIGN}>
          <Trans>Ready to Assign</Trans>
        </option>
      )}
      {groups.map(group => (
        <optgroup key={group.id} label={group.name}>
          {(group.categories ?? [])
            .filter(category => !category.hidden && category.id !== excludeId)
            .map(category => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}
