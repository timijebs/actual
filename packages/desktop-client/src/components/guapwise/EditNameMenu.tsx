import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import type {
  CategoryEntity,
  CategoryGroupEntity,
} from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import {
  useCreateCategoryGroupMutation,
  useCreateCategoryMutation,
  useDeleteCategoryGroupMutation,
  useDeleteCategoryMutation,
  useSaveCategoryGroupMutation,
  useSaveCategoryMutation,
} from '#budget';
import { useSelector } from '#redux';

import { AccountPicker } from './CategoryAccounts';
import { GwPopover } from './GwPopover';
import { PhoneIcon } from './phone/icons';
import { PlusIcon } from './PlanTable';
import { EditorButton, Field, inputClass } from './TargetEditor';
import { gw } from './tokens';
import {
  CATEGORY_ACCOUNTS_PREF,
  readAccountIds,
  useSaveCategoryAccounts,
} from './usualAccounts';

type EditNameMenuProps =
  | { kind: 'category'; category: CategoryEntity; children: ReactNode }
  | { kind: 'group'; group: CategoryGroupEntity; children: ReactNode };

/**
 * A category's or group's name with a pencil that shows while you point at
 * the row. The pencil, or a right-click anywhere on the row, opens a small
 * menu to rename it, hide it or delete it.
 */
export function EditNameMenu(props: EditNameMenuProps) {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const saveCategory = useSaveCategoryMutation();
  const deleteCategory = useDeleteCategoryMutation();
  const saveGroup = useSaveCategoryGroupMutation();
  const deleteGroup = useDeleteCategoryGroupMutation();
  const currentName =
    props.kind === 'category' ? props.category.name : props.group.name;
  const [name, setName] = useState(currentName);
  // Groups: set the usual accounts of every category in them at once.
  const [isPickingAccounts, setIsPickingAccounts] = useState(false);
  const saveAccounts = useSaveCategoryAccounts();
  const synced = useSelector(state => state.prefs.synced);
  const groupCategoryIds =
    props.kind === 'group'
      ? (props.group.categories ?? []).map(category => category.id)
      : [];
  // Ticked: the accounts every category in the group already has.
  const sharedAccounts = groupCategoryIds
    .map(id => readAccountIds(synced[`${CATEGORY_ACCOUNTS_PREF}${id}`]))
    .reduce<string[] | null>(
      (shared, ids) =>
        shared == null ? ids : shared.filter(id => ids.includes(id)),
      null,
    );

  const close = () => setIsOpen(false);

  // A right-click anywhere on the row opens this menu too (but not on an
  // amount being typed, which keeps the browser's copy and paste).
  useEffect(() => {
    const row = triggerRef.current?.closest('[role="row"]');
    if (!row) {
      return;
    }
    const onContextMenu = (event: Event) => {
      if (
        event.target instanceof Element &&
        event.target.closest('input, textarea')
      ) {
        return;
      }
      event.preventDefault();
      setName(currentName);
      setIsOpen(true);
    };
    row.addEventListener('contextmenu', onContextMenu);
    return () => row.removeEventListener('contextmenu', onContextMenu);
  }, [currentName]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed && trimmed !== currentName) {
      if (props.kind === 'category') {
        saveCategory.mutate({ category: { ...props.category, name: trimmed } });
      } else {
        saveGroup.mutate({ group: { ...props.group, name: trimmed } });
      }
    }
    close();
  };

  const onHide = () => {
    if (props.kind === 'category') {
      saveCategory.mutate({ category: { ...props.category, hidden: true } });
    } else {
      saveGroup.mutate({ group: { ...props.group, hidden: true } });
    }
    close();
  };

  const onDelete = () => {
    if (props.kind === 'category') {
      deleteCategory.mutate({ id: props.category.id });
    } else {
      deleteGroup.mutate({ id: props.group.id });
    }
    close();
  };

  return (
    <>
      {props.children}
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={t('Rename, hide or delete {{name}}', { name: currentName })}
        title={t('Rename, hide or delete')}
        data-guide={props.kind === 'category' ? 'category-name' : undefined}
        onClick={() => {
          setName(currentName);
          setIsOpen(true);
        }}
        className={`gw-edit-name ${css({
          display: 'grid',
          placeItems: 'center',
          flexShrink: 0,
          width: 22,
          height: 22,
          padding: 0,
          border: 0,
          borderRadius: 999,
          background: 'transparent',
          color: gw.muted,
          cursor: 'pointer',
          opacity: 0,
          '&:focus-visible, &[aria-expanded="true"]': { opacity: 1 },
          '&:hover': { background: gw.tile, color: gw.gold },
        })}`}
      >
        <PhoneIcon name="pencil" size={13} />
      </button>
      <GwPopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom start"
        width={280}
      >
        <form
          onSubmit={onSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <Field
            label={
              props.kind === 'category' ? t('Category name') : t('Group name')
            }
          >
            <input
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just opened this menu
              autoFocus
              value={name}
              onChange={event => setName(event.target.value)}
              onFocus={event => event.target.select()}
              className={inputClass}
            />
          </Field>
          <div style={{ display: 'flex', gap: 8 }}>
            <EditorButton onPress={close}>
              <Trans>Cancel</Trans>
            </EditorButton>
            <EditorButton isPrimary isDisabled={!name.trim()} type="submit">
              <Trans>OK</Trans>
            </EditorButton>
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 13,
            }}
          >
            <MenuLink onPress={onHide}>
              <Trans>Hide</Trans>
            </MenuLink>
            {props.kind === 'group' && groupCategoryIds.length > 0 && (
              <MenuLink
                onPress={() => {
                  close();
                  setIsPickingAccounts(true);
                }}
              >
                <Trans>Usual accounts</Trans>
              </MenuLink>
            )}
            <MenuLink tone="danger" onPress={onDelete}>
              <Trans>Delete</Trans>
            </MenuLink>
          </div>
        </form>
      </GwPopover>
      {props.kind === 'group' && (
        <AccountPicker
          triggerRef={triggerRef}
          isOpen={isPickingAccounts}
          onOpenChange={setIsPickingAccounts}
          placement="bottom start"
          title={t('Usual accounts for {{name}}', { name: currentName })}
          note={t('Sets them for every category in this group.')}
          selected={sharedAccounts ?? []}
          onSave={ids => void saveAccounts(groupCategoryIds, ids)}
        />
      )}
    </>
  );
}

/** The "+" beside a group name that adds a category to it, like YNAB. */
export function AddCategoryButton({ group }: { group: CategoryGroupEntity }) {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState('');
  const createCategory = useCreateCategoryMutation();

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed) {
      createCategory.mutate({
        name: trimmed,
        groupId: group.id,
        isIncome: false,
        isHidden: false,
      });
    }
    setIsOpen(false);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`gw-add-category ${css({
          display: 'grid',
          placeItems: 'center',
          width: 22,
          height: 22,
          padding: 0,
          borderRadius: 999,
          border: 0,
          background: gw.tile,
          color: gw.gold,
          font: 'inherit',
          fontSize: 16,
          lineHeight: 1,
          cursor: 'pointer',
          opacity: 0,
          '&:focus-visible': { opacity: 1 },
          '&:hover': { background: gw.tileHover },
        })}`}
        aria-label={t('Add a category to {{name}}', { name: group.name })}
        onClick={() => {
          setName('');
          setIsOpen(true);
        }}
      >
        +
      </button>
      <GwPopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom start"
        width={280}
      >
        <form
          onSubmit={onSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <Field label={t('New category')}>
            <input
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just opened this menu
              autoFocus
              value={name}
              placeholder={t('🛒 Groceries')}
              onChange={event => setName(event.target.value)}
              className={inputClass}
            />
          </Field>
          <div style={{ display: 'flex', gap: 8 }}>
            <EditorButton onPress={() => setIsOpen(false)}>
              <Trans>Cancel</Trans>
            </EditorButton>
            <EditorButton isPrimary isDisabled={!name.trim()} type="submit">
              <Trans>OK</Trans>
            </EditorButton>
          </div>
        </form>
      </GwPopover>
    </>
  );
}

function MenuLink({
  tone,
  onPress,
  children,
}: {
  tone?: 'danger';
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={css({
        padding: 0,
        border: 0,
        background: 'transparent',
        color: tone === 'danger' ? gw.red : gw.lilac,
        font: 'inherit',
        fontWeight: 600,
        cursor: 'pointer',
        '&:hover': { textDecoration: 'underline' },
      })}
    >
      {children}
    </button>
  );
}

/**
 * + Category group: like YNAB, a small pop-up under the button asks for the
 * new group's name.
 */
export function AddGroupButton() {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState('');
  const createGroup = useCreateCategoryGroupMutation();

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed) createGroup.mutate({ name: trimmed });
    setIsOpen(false);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={t('Category group')}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => {
          setName('');
          setIsOpen(true);
        }}
        className={css({
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          minHeight: 30,
          padding: '0 8px',
          borderRadius: 8,
          border: 0,
          background: 'transparent',
          color: gw.gold,
          font: 'inherit',
          fontSize: 14,
          fontWeight: 500,
          letterSpacing: 0,
          textTransform: 'none',
          cursor: 'pointer',
          '&:hover': { background: gw.tile },
        })}
      >
        <PlusIcon />
        <span className="gw-roomy-only">
          <Trans>Category group</Trans>
        </span>
      </button>
      <GwPopover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        placement="bottom start"
        width={260}
      >
        <form
          onSubmit={onSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <input
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just opened this pop-up
            autoFocus
            aria-label={t('New category group')}
            value={name}
            placeholder={t('New category group')}
            onChange={event => setName(event.target.value)}
            className={inputClass}
          />
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <EditorButton onPress={() => setIsOpen(false)}>
              <Trans>Cancel</Trans>
            </EditorButton>
            <EditorButton isPrimary isDisabled={!name.trim()} type="submit">
              <Trans>OK</Trans>
            </EditorButton>
          </div>
        </form>
      </GwPopover>
    </>
  );
}
