import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { css } from '@emotion/css';

import { useSaveCategoryGroupMutation, useSaveCategoryMutation } from '#budget';
import { useCategories } from '#hooks/useCategories';

import { gw } from './tokens';

/**
 * Hidden categories and groups, folded away at the bottom of the Plan like
 * YNAB's, each with a way to bring it back.
 */
export function HiddenCategories() {
  const { t } = useTranslation();
  const { data: categories } = useCategories();
  const saveCategory = useSaveCategoryMutation();
  const saveGroup = useSaveCategoryGroupMutation();
  const [isOpen, setIsOpen] = useState(false);

  const groups = (categories?.grouped ?? []).filter(group => !group.is_income);
  const hiddenGroups = groups.filter(group => group.hidden);
  const hiddenCategories = groups
    .filter(group => !group.hidden)
    .flatMap(group => group.categories ?? [])
    .filter(category => category.hidden);
  const count = hiddenGroups.length + hiddenCategories.length;

  if (count === 0) {
    return null;
  }

  const rowClass = css({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '6px 20px 6px 56px',
    borderTop: `1px solid ${gw.line}`,
    color: gw.muted,
    fontSize: 14,
  });
  const showClass = css({
    padding: '2px 8px',
    borderRadius: 8,
    border: 0,
    background: 'transparent',
    color: gw.lilac,
    font: 'inherit',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    '&:hover': { background: gw.tile },
  });

  return (
    <div>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className={css({
          width: '100%',
          padding: '10px 20px',
          border: 0,
          background: 'transparent',
          color: gw.muted,
          font: 'inherit',
          fontSize: 13,
          fontWeight: 600,
          textAlign: 'left',
          cursor: 'pointer',
          '&:hover': { color: gw.text },
        })}
      >
        {isOpen
          ? t('Hide hidden categories ({{count}})', { count })
          : t('Show hidden categories ({{count}})', { count })}
      </button>
      {isOpen && (
        <>
          {hiddenGroups.map(group => (
            <div key={group.id} className={rowClass}>
              <span style={{ fontWeight: 700 }}>{group.name}</span>
              <button
                type="button"
                className={showClass}
                onClick={() =>
                  saveGroup.mutate({ group: { ...group, hidden: false } })
                }
              >
                <Trans>Unhide</Trans>
              </button>
            </div>
          ))}
          {hiddenCategories.map(category => (
            <div key={category.id} className={rowClass}>
              <span>{category.name}</span>
              <button
                type="button"
                className={showClass}
                onClick={() =>
                  saveCategory.mutate({
                    category: { ...category, hidden: false },
                  })
                }
              >
                <Trans>Unhide</Trans>
              </button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
