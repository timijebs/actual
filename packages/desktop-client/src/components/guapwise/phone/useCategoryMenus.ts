import { useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';

import {
  useCreateCategoryGroupMutation,
  useCreateCategoryMutation,
  useDeleteCategoryGroupMutation,
  useDeleteCategoryMutation,
  useSaveCategoryGroupMutation,
  useSaveCategoryMutation,
  useSortCategoriesMutation,
} from '#budget';
import { useCategories } from '#hooks/useCategories';
import { useLocale } from '#hooks/useLocale';
import { collapseModals, pushModal } from '#modals/modalsSlice';
import type { Modal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

const saveNote = (id: string, note: string) =>
  void send('notes-save', { id, note });

/**
 * The sheets that change the budget's own shape: rename, hide, delete or
 * add a category or a group, and write a note about one.
 */
export function useCategoryMenus() {
  const { t } = useTranslation();
  const locale = useLocale();
  const dispatch = useDispatch();
  const { data } = useCategories();
  const createCategory = useCreateCategoryMutation();
  const saveCategory = useSaveCategoryMutation();
  const deleteCategory = useDeleteCategoryMutation();
  const createGroup = useCreateCategoryGroupMutation();
  const saveGroup = useSaveCategoryGroupMutation();
  const deleteGroup = useDeleteCategoryGroupMutation();
  const sortCategories = useSortCategoriesMutation();

  const open = (modal: Modal) => dispatch(pushModal({ modal }));
  const closeDownTo = (rootModalName: Modal['name']) =>
    dispatch(collapseModals({ rootModalName }));

  const editNote = (id: string, name: string) =>
    open({ name: 'notes', options: { id, name, onSave: saveNote } });

  const addCategory = (groupId: string, isIncome = false) =>
    open({
      name: 'new-category',
      options: {
        onValidate: name => (name ? null : t('Give it a name.')),
        onSubmit: async name => {
          createCategory.mutate(
            { name, groupId, isIncome, isHidden: false },
            { onSettled: () => closeDownTo('category-group-menu') },
          );
        },
      },
    });

  const addGroup = () =>
    open({
      name: 'new-category-group',
      options: {
        onValidate: name => (name ? null : t('Give it a name.')),
        onSubmit: async name => {
          createGroup.mutate({ name });
        },
      },
    });

  const openCategoryMenu = (
    categoryId: string,
    { onDeleted }: { onDeleted?: () => void } = {},
  ) =>
    open({
      name: 'category-menu',
      options: {
        categoryId,
        onSave: category => saveCategory.mutate({ category }),
        onEditNotes: id =>
          editNote(id, data?.list.find(each => each.id === id)?.name ?? ''),
        onDelete: (id, transferId) => {
          closeDownTo('category-menu');
          deleteCategory.mutate({ id, transferId });
          onDeleted?.();
        },
      },
    });

  const openGroupMenu = (groupId: string) =>
    open({
      name: 'category-group-menu',
      options: {
        groupId,
        onSave: group => saveGroup.mutate({ group }),
        onAddCategory: addCategory,
        onEditNotes: id =>
          editNote(id, data?.grouped.find(each => each.id === id)?.name ?? ''),
        onDelete: (id, transferId) => {
          closeDownTo('category-group-menu');
          deleteGroup.mutate({ id, transferId });
        },
        onSortCategories: (id, direction) =>
          sortCategories.mutate({ groupId: id, direction }),
      },
    });

  const editMonthNote = (month: string) =>
    editNote(`budget-${month}`, monthUtils.format(month, 'MMMM yyyy', locale));

  return {
    addCategory,
    addGroup,
    openCategoryMenu,
    openGroupMenu,
    editMonthNote,
  };
}
