import { useState } from 'react';
import type { FormEvent, RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useCreateCategoryMutation } from '#budget';
import { useCategories } from '#hooks/useCategories';

import { GwPopover } from './GwPopover';
import { EditorButton, Field, inputClass } from './TargetEditor';

type NewCategoryPopoverProps = {
  triggerRef: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Called with the new category, so the transaction can use it. */
  onCreated: (categoryId: string) => void;
};

/**
 * The category picker's "New category": names a category and picks its
 * group, then puts it on the transaction being edited.
 */
export function NewCategoryPopover({
  triggerRef,
  isOpen,
  onOpenChange,
  onCreated,
}: NewCategoryPopoverProps) {
  const { t } = useTranslation();
  const { data: { grouped = [] } = {} } = useCategories();
  const groups = grouped.filter(group => !group.is_income && !group.hidden);
  const [name, setName] = useState('');
  const [groupId, setGroupId] = useState('');
  const createCategory = useCreateCategoryMutation();
  const pickedGroup = groupId || groups[0]?.id || '';

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !pickedGroup) {
      return;
    }
    // A name that is taken keeps the pop-up open, beside the message about it
    createCategory.mutate(
      {
        name: trimmed,
        groupId: pickedGroup,
        isIncome: false,
        isHidden: false,
      },
      {
        onSuccess: id => {
          setName('');
          onOpenChange(false);
          onCreated(id);
        },
      },
    );
  };

  return (
    <GwPopover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement="bottom start"
      width={300}
    >
      <form
        onSubmit={onSubmit}
        style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <Field label={t('New category')}>
          <input
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just asked for a new category
            autoFocus
            value={name}
            placeholder={t('🛒 Groceries')}
            onChange={event => setName(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label={t('In group')}>
          <select
            value={pickedGroup}
            onChange={event => setGroupId(event.target.value)}
            className={inputClass}
          >
            {groups.map(group => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
        </Field>
        <div style={{ display: 'flex', gap: 8 }}>
          <EditorButton onPress={() => onOpenChange(false)}>
            <Trans>Cancel</Trans>
          </EditorButton>
          <EditorButton
            isPrimary
            isDisabled={!name.trim() || createCategory.isPending}
            type="submit"
          >
            <Trans>Create</Trans>
          </EditorButton>
        </div>
      </form>
    </GwPopover>
  );
}
