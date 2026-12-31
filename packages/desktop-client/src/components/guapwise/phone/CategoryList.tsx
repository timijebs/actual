import type { CategoryEntity } from '@actual-app/core/types/models';

import { splitEmoji } from '#components/guapwise/planUtils';
import { gw } from '#components/guapwise/tokens';
import { useFormat } from '#hooks/useFormat';

import {
  CategoryRing,
  Money,
  PhoneCard,
  phoneRowClass,
  pressable,
  RowText,
  SectionLabel,
} from './ui';
import type { CategoryMonth } from './useBudgetNumbers';

export type CategoryListGroup = {
  id: string;
  name: string;
  categories: CategoryEntity[];
};

/** Categories to pick from, each with what it has left. */
export function CategoryList({
  groups,
  months,
  onPick,
}: {
  groups: CategoryListGroup[];
  months: Map<string, CategoryMonth>;
  onPick: (category: CategoryEntity) => void;
}) {
  const format = useFormat();
  return groups.map(group => (
    <div
      key={group.id}
      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <SectionLabel>{group.name}</SectionLabel>
      <PhoneCard>
        {group.categories.map(category => {
          const { emoji, label } = splitEmoji(category.name);
          const data = months.get(category.id);
          const left = data?.numbers.balance ?? 0;
          return (
            <button
              key={category.id}
              type="button"
              onClick={() => onPick(category)}
              className={`${pressable} ${phoneRowClass}`}
              style={{ minHeight: 58 }}
            >
              <CategoryRing
                size={40}
                emoji={emoji}
                label={label}
                status={data?.status ?? 'empty'}
                progress={data?.progress ?? 0}
              />
              <RowText title={label} />
              {data && (
                <Money
                  colour={left < 0 ? gw.red : left === 0 ? gw.muted : gw.text}
                >
                  {format(left, 'financial')}
                </Money>
              )}
            </button>
          );
        })}
      </PhoneCard>
    </div>
  ));
}
