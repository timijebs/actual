import { useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Popover } from '@actual-app/components/popover';
import { css } from '@emotion/css';

import { useSaveCategoryGroupMutation, useSaveCategoryMutation } from '#budget';
import { useCategories } from '#hooks/useCategories';

import { gw } from './tokens';

/**
 * Like YNAB, hidden categories sit behind a link at the bottom of the Plan.
 * It opens a small pop-up, grouped by category group, where a click on a
 * name brings that category back.
 */
export function HiddenCategories() {
  const { t } = useTranslation();
  const { data: categories } = useCategories();
  const saveCategory = useSaveCategoryMutation();
  const saveGroup = useSaveCategoryGroupMutation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  const groups = (categories?.grouped ?? []).filter(group => !group.is_income);
  const hiddenGroups = groups.filter(group => group.hidden);
  // Visible groups that hold hidden categories, with just those categories.
  const groupsWithHidden = groups
    .filter(group => !group.hidden)
    .map(group => ({
      group,
      hidden: (group.categories ?? []).filter(category => category.hidden),
    }))
    .filter(entry => entry.hidden.length > 0);
  const count =
    hiddenGroups.length +
    groupsWithHidden.reduce((sum, entry) => sum + entry.hidden.length, 0);

  if (count === 0) {
    return null;
  }

  const nameClass = css({
    display: 'block',
    width: '100%',
    padding: '4px 8px 4px 20px',
    borderRadius: 6,
    border: 0,
    background: 'transparent',
    color: gw.lilac,
    font: 'inherit',
    fontSize: 14,
    textAlign: 'left',
    cursor: 'pointer',
    '&:hover': { background: gw.tile, color: gw.text },
  });

  const unhideAll = () => {
    for (const group of hiddenGroups) {
      saveGroup.mutate({ group: { ...group, hidden: false } });
    }
    for (const { hidden } of groupsWithHidden) {
      for (const category of hidden) {
        saveCategory.mutate({ category: { ...category, hidden: false } });
      }
    }
    setIsOpen(false);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(true)}
        className={css({
          width: '100%',
          padding: '10px 20px',
          border: 0,
          background: 'transparent',
          color: gw.muted,
          font: 'inherit',
          fontSize: 13,
          fontWeight: 500,
          textAlign: 'left',
          cursor: 'pointer',
          '&:hover': { color: gw.text },
        })}
      >
        {t('Hidden categories ({{count}})', { count })}
      </button>
      <Popover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="top start"
        style={{
          padding: 14,
          width: 300,
          maxHeight: 420,
          overflowY: 'auto',
          background: gw.surface,
          border: `1px solid ${gw.line}`,
          borderRadius: 14,
          color: gw.text,
        }}
      >
        <h3
          style={{
            margin: '0 0 10px',
            paddingBottom: 10,
            borderBottom: `1px solid ${gw.line}`,
            fontSize: 15,
            fontWeight: 600,
          }}
        >
          <Trans>Click to unhide a category</Trans>
        </h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {groupsWithHidden.map(({ group, hidden }) => (
            <div key={group.id}>
              <div style={{ fontSize: 13, fontWeight: 600, color: gw.muted }}>
                {group.name}
              </div>
              {hidden.map(category => (
                <button
                  key={category.id}
                  type="button"
                  className={nameClass}
                  onClick={() =>
                    saveCategory.mutate({
                      category: { ...category, hidden: false },
                    })
                  }
                >
                  {withoutHiddenMark(category.name)}
                </button>
              ))}
            </div>
          ))}
          {hiddenGroups.length > 0 && (
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: gw.muted }}>
                <Trans>Hidden groups</Trans>
              </div>
              {hiddenGroups.map(group => (
                <button
                  key={group.id}
                  type="button"
                  className={nameClass}
                  onClick={() =>
                    saveGroup.mutate({ group: { ...group, hidden: false } })
                  }
                >
                  {withoutHiddenMark(group.name)}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={unhideAll}
          className={css({
            width: '100%',
            marginTop: 12,
            minHeight: 36,
            borderRadius: 10,
            border: 0,
            background: gw.tile,
            color: gw.text,
            font: 'inherit',
            fontSize: 14,
            fontWeight: 500,
            cursor: 'pointer',
            '&:hover': { background: gw.tileHover },
          })}
        >
          <Trans>Unhide all</Trans>
        </button>
      </Popover>
    </>
  );
}

/** YNAB's export adds "(hidden)" to hidden names; the list says it already. */
function withoutHiddenMark(name: string) {
  return name.replace(/\s*\(hidden\)$/i, '');
}
