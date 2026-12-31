import { useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';

import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { usePayees } from '#hooks/usePayees';
import type { Modal } from '#modals/modalsSlice';
import { useCreatePayeeMutation } from '#payees';

import { PhoneSheet } from './PhoneSheet';
import { AccountPicker, CategoryPicker, PayeePicker } from './Pickers';
import { usePayeeHabits } from './usePayeeHabits';

type OptionsOf<Name extends Modal['name']> =
  Extract<Modal, { name: Name }> extends { options: infer Options }
    ? Options
    : never;

/** On the phone, forms pick from the same lists as the Add sheet. */

export function PickPayeeSheet({
  onSelect,
  showNoneOption,
  onClose,
}: OptionsOf<'payee-autocomplete'>) {
  const { t } = useTranslation();
  const { data: payees = [] } = usePayees();
  const { data: accounts = [] } = useAccounts();
  const { data: categories } = useCategories();
  const habits = usePayeeHabits();
  const createPayee = useCreatePayeeMutation();
  return (
    <PhoneSheet
      name="payee-autocomplete"
      title={t('Payee')}
      isTall
      onClose={onClose}
    >
      {({ close }) => {
        const pick = (id: string | null) => {
          onSelect(id);
          close();
        };
        return (
          <PayeePicker
            payees={payees}
            habits={habits}
            categories={categories?.list ?? []}
            transferAccounts={accounts.filter(account => !account.closed)}
            onPick={payee => pick(payee.id)}
            onPickNew={async name =>
              pick(await createPayee.mutateAsync({ name }))
            }
            onPickNone={showNoneOption ? () => pick(null) : undefined}
          />
        );
      }}
    </PhoneSheet>
  );
}

export function PickCategorySheet({
  title,
  month,
  onSelect,
  categoryGroups,
  showHiddenCategories,
  showNoneOption,
  closeOnSelect = true,
  onClose,
}: OptionsOf<'category-autocomplete'>) {
  const { t } = useTranslation();
  return (
    <PhoneSheet
      name="category-autocomplete"
      title={title || t('Category')}
      isTall
      onClose={onClose}
    >
      {({ close }) => (
        <CategoryPicker
          month={month ?? monthUtils.currentMonth()}
          categoryGroups={categoryGroups}
          isHiddenShown={showHiddenCategories}
          onPick={category => {
            onSelect?.(category.id, category.name);
            if (closeOnSelect) {
              close();
            }
          }}
          onPickNone={
            showNoneOption
              ? () => {
                  onSelect(null, '');
                  close();
                }
              : undefined
          }
        />
      )}
    </PhoneSheet>
  );
}

export function PickAccountSheet({
  onSelect,
  includeClosedAccounts = true,
  hiddenAccounts = [],
  onClose,
}: OptionsOf<'account-autocomplete'>) {
  const { t } = useTranslation();
  const { data: accounts = [] } = useAccounts();
  return (
    <PhoneSheet
      name="account-autocomplete"
      title={t('Account')}
      onClose={onClose}
    >
      {({ close }) => (
        <AccountPicker
          accounts={accounts.filter(
            account =>
              (includeClosedAccounts || !account.closed) &&
              !hiddenAccounts.includes(account.id),
          )}
          onPick={account => {
            onSelect(account.id, account.name);
            close();
          }}
        />
      )}
    </PhoneSheet>
  );
}
