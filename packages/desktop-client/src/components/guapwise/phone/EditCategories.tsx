import { Trans, useTranslation } from 'react-i18next';

import type { CategoryGroupEntity } from '@actual-app/core/types/models';

import { useMoveCategoryGroupMutation, useMoveCategoryMutation } from '#budget';
import { splitEmoji } from '#components/guapwise/planUtils';
import { gw } from '#components/guapwise/tokens';
import { MOBILE_NAV_SPACE } from '#components/mobile/MobileNavTabs';
import { MobilePageHeader, Page } from '#components/Page';

import { stepCategory, stepGroup } from './moveInOrder';
import {
  IconButton,
  LinkRow,
  PAGE_SIDE,
  PhoneCard,
  phoneRowClass,
  RowText,
  RowTile,
  WideButton,
} from './ui';
import { useCategoryMenus } from './useCategoryMenus';

/**
 * The Budget's own shape: put categories and groups in order with the
 * arrows, open one to rename, hide or delete it, and add new ones. Hidden
 * ones and income are here too.
 */
export function EditCategories({
  groups,
  onDone,
}: {
  groups: CategoryGroupEntity[];
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const { addCategory, addGroup, openCategoryMenu, openGroupMenu } =
    useCategoryMenus();
  const moveCategory = useMoveCategoryMutation();
  const moveGroup = useMoveCategoryGroupMutation();
  // Money in and money out never mix, so each side has its own order
  const spending = groups.filter(group => !group.is_income);
  const income = groups.filter(group => group.is_income);

  const renderGroup = (
    group: CategoryGroupEntity,
    side: CategoryGroupEntity[],
  ) => {
    const ids = side.map(each => each.id);
    const order = side.map(each => ({
      id: each.id,
      categories: (each.categories ?? []).map(category => category.id),
    }));
    const upGroup = stepGroup(ids, group.id, 'up');
    const downGroup = stepGroup(ids, group.id, 'down');
    return (
      <PhoneCard key={group.id} aria-label={group.name}>
        <div className={phoneRowClass} style={{ gap: 4 }}>
          <RowText
            title={<strong>{group.name}</strong>}
            note={group.hidden ? t('Hidden') : null}
            isQuiet={!!group.hidden}
          />
          {!group.is_income && (
            <>
              <EditButton
                icon="up"
                label={t('Move {{name}} up', { name: group.name })}
                disabled={!upGroup}
                onClick={() =>
                  upGroup &&
                  moveGroup.mutate({ id: group.id, targetId: upGroup.before })
                }
              />
              <EditButton
                icon="down"
                label={t('Move {{name}} down', { name: group.name })}
                disabled={!downGroup}
                onClick={() =>
                  downGroup &&
                  moveGroup.mutate({ id: group.id, targetId: downGroup.before })
                }
              />
            </>
          )}
          <EditButton
            icon="more"
            label={t('Change {{name}}', { name: group.name })}
            onClick={() => openGroupMenu(group.id)}
          />
        </div>
        {(group.categories ?? []).map(category => {
          const { emoji, label } = splitEmoji(category.name);
          const up = stepCategory(order, category.id, 'up');
          const down = stepCategory(order, category.id, 'down');
          return (
            <div
              key={category.id}
              className={phoneRowClass}
              style={{ gap: 4, minHeight: 56 }}
            >
              <span style={{ marginRight: 8 }}>
                <RowTile
                  size={36}
                  emoji={emoji ?? label.slice(0, 1).toUpperCase()}
                  colour={gw.muted}
                />
              </span>
              <RowText
                title={label}
                note={category.hidden ? t('Hidden') : null}
                isQuiet={!!category.hidden}
              />
              <EditButton
                icon="up"
                label={t('Move {{name}} up', { name: label })}
                disabled={!up}
                onClick={() =>
                  up &&
                  moveCategory.mutate({
                    id: category.id,
                    groupId: up.groupId,
                    targetId: up.before,
                  })
                }
              />
              <EditButton
                icon="down"
                label={t('Move {{name}} down', { name: label })}
                disabled={!down}
                onClick={() =>
                  down &&
                  moveCategory.mutate({
                    id: category.id,
                    groupId: down.groupId,
                    targetId: down.before,
                  })
                }
              />
              <EditButton
                icon="more"
                label={t('Change {{name}}', { name: label })}
                onClick={() => openCategoryMenu(category.id)}
              />
            </div>
          );
        })}
        <LinkRow
          icon="plus"
          title={t('Add a category')}
          hasArrow={false}
          onClick={() => addCategory(group.id, !!group.is_income)}
        />
      </PhoneCard>
    );
  };

  return (
    <Page
      padding={0}
      header={
        <MobilePageHeader
          title={
            <span style={{ fontSize: 'min(26px, 6.6vw)' }}>
              <Trans>Edit categories</Trans>
            </span>
          }
          rightContent={
            <WideButton
              isPrimary
              onClick={onDone}
              style={{ minHeight: 44, borderRadius: 15 }}
            >
              <Trans>Done</Trans>
            </WideButton>
          }
        />
      }
    >
      <div
        style={{
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          padding: `4px ${PAGE_SIDE}px ${MOBILE_NAV_SPACE}`,
          color: gw.text,
          fontFamily: gw.font,
        }}
      >
        {spending.map(group => renderGroup(group, spending))}
        <PhoneCard>
          <LinkRow
            icon="plus"
            title={t('Add a group')}
            hasArrow={false}
            onClick={addGroup}
          />
        </PhoneCard>
        {income.map(group => renderGroup(group, income))}
      </div>
    </Page>
  );
}

function EditButton(props: Parameters<typeof IconButton>[0]) {
  return (
    <IconButton
      {...props}
      style={{ width: 38, background: 'transparent', color: gw.muted }}
    />
  );
}
