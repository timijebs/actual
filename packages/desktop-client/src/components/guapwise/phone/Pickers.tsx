import { useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type {
  AccountEntity,
  CategoryEntity,
  CategoryGroupEntity,
  PayeeEntity,
} from '@actual-app/core/types/models';

import { gw } from '#components/guapwise/tokens';
import { isUnassignedCategory } from '#components/guapwise/unassignedCategory';
import { useCategories } from '#hooks/useCategories';
import { useLocationPermission } from '#hooks/useLocationPermission';
import { useNearbyPayees } from '#hooks/useNearbyPayees';
import { useDeletePayeeLocationMutation } from '#payees';

import { CategoryList } from './CategoryList';
import { PhoneIcon } from './icons';
import { suggestPayees } from './payeeHabits';
import type { PayeeHabit } from './payeeHabits';
import { PhoneSearch } from './PhoneSearch';
import {
  LinkRow,
  PhoneCard,
  phoneRowClass,
  pressable,
  RowText,
  SectionLabel,
} from './ui';
import { useBudgetNumbers } from './useBudgetNumbers';

/** The lists a phone sheet picks a payee, a category or an account from. */

export function PayeePicker({
  text: startText = '',
  payees,
  habits,
  categories,
  transferAccounts = [],
  onPick,
  onPickNew,
  onPickNone,
}: {
  text?: string;
  payees: readonly PayeeEntity[];
  habits: Map<string, PayeeHabit>;
  categories: readonly CategoryEntity[];
  /** Also offers a transfer with these accounts. */
  transferAccounts?: readonly AccountEntity[];
  onPick: (payee: PayeeEntity) => void;
  onPickNew: (name: string) => void;
  onPickNone?: () => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(startText);
  const { isGranted } = useLocationPermission();
  const { data: nearby = [] } = useNearbyPayees({ enabled: isGranted });
  const forgetPlace = useDeletePayeeLocationMutation();
  const name = text.trim();
  const needle = name.toLowerCase();
  const found = suggestPayees(payees, [...habits.keys()], text, 30);
  const foundNearby = nearby.filter(each =>
    each.payee.name.toLowerCase().includes(needle),
  );
  const transfers = transferAccounts.flatMap(account => {
    const payee = payees.find(each => each.transfer_acct === account.id);
    return payee && account.name.toLowerCase().includes(needle)
      ? [{ account, payee }]
      : [];
  });
  const isNew =
    name !== '' &&
    !payees.some(
      payee => !payee.transfer_acct && payee.name.toLowerCase() === needle,
    );

  return (
    <>
      <PhoneSearch
        isFocused
        value={text}
        onChange={setText}
        placeholder={t('Shop, person or company')}
      />
      {foundNearby.length > 0 && (
        <Section title={t('Near you')}>
          {foundNearby.map(({ payee, location }) => (
            <div key={location.id} style={{ display: 'flex' }}>
              <button
                type="button"
                onClick={() => onPick(payee)}
                className={`${pressable} ${phoneRowClass}`}
                style={{ minHeight: 54, flex: 1, minWidth: 0 }}
              >
                <RowText title={payee.name} />
              </button>
              <button
                type="button"
                aria-label={t('Forget this place for {{name}}', {
                  name: payee.name,
                })}
                onClick={() => forgetPlace.mutate(location.id)}
                className={pressable}
                style={{ width: 44, color: gw.muted }}
              >
                <PhoneIcon name="close" size={16} />
              </button>
            </div>
          ))}
        </Section>
      )}
      {(isNew || found.length > 0) && (
        <PhoneCard>
          {isNew && (
            <LinkRow
              icon="plus"
              title={t('Add "{{name}}"', { name })}
              hasArrow={false}
              onClick={() => onPickNew(name)}
            />
          )}
          {found.map(payee => {
            const category = categories.find(
              each => each.id === habits.get(payee.id)?.category,
            );
            return (
              <button
                key={payee.id}
                type="button"
                onClick={() => onPick(payee)}
                className={`${pressable} ${phoneRowClass}`}
                style={{ minHeight: 54 }}
              >
                <RowText title={payee.name} />
                {category && (
                  <span style={{ color: gw.muted, fontSize: 14 }}>
                    {category.name}
                  </span>
                )}
              </button>
            );
          })}
        </PhoneCard>
      )}
      {transfers.length > 0 && (
        <Section title={t('Transfer with one of your accounts')}>
          {transfers.map(({ account, payee }) => (
            <LinkRow
              key={account.id}
              icon="move"
              iconColour={gw.lilac}
              title={account.name}
              hasArrow={false}
              onClick={() => onPick(payee)}
            />
          ))}
        </Section>
      )}
      {onPickNone && name === '' && (
        <NoneRow title={t('No payee')} onPress={onPickNone} />
      )}
    </>
  );
}

export function CategoryPicker({
  month,
  isIncomeFirst = false,
  categoryGroups,
  isHiddenShown = false,
  onPick,
  onPickNone,
}: {
  month: string;
  isIncomeFirst?: boolean;
  /** Only these; every category without it. */
  categoryGroups?: readonly CategoryGroupEntity[];
  isHiddenShown?: boolean;
  onPick: (category: CategoryEntity) => void;
  onPickNone?: () => void;
}) {
  const { t } = useTranslation();
  const { data } = useCategories();
  const [text, setText] = useState('');
  const needle = text.trim().toLowerCase();
  const groups = (categoryGroups ?? data?.grouped ?? [])
    .filter(group => isHiddenShown || !group.hidden)
    .map(group => ({
      id: group.id,
      name: group.is_income ? t('Income') : group.name,
      isIncome: !!group.is_income,
      categories: (group.categories ?? [])
        .filter(each => isHiddenShown || !each.hidden)
        .map(each =>
          isUnassignedCategory(each)
            ? { ...each, name: t('Unassigned') }
            : each,
        )
        .filter(each => each.name.toLowerCase().includes(needle)),
    }))
    .filter(group => group.categories.length > 0)
    .sort((a, b) =>
      isIncomeFirst ? Number(b.isIncome) - Number(a.isIncome) : 0,
    );
  const months = useBudgetNumbers(
    month,
    groups.filter(group => !group.isIncome).flatMap(group => group.categories),
  );

  return (
    <>
      <PhoneSearch
        value={text}
        onChange={setText}
        placeholder={t('Find a category')}
      />
      {groups.length === 0 && needle !== '' && (
        <NothingFound words={t('No category with that name.')} />
      )}
      <CategoryList groups={groups} months={months} onPick={onPick} />
      {onPickNone && needle === '' && (
        <NoneRow title={t('No category yet')} onPress={onPickNone} />
      )}
    </>
  );
}

export function AccountPicker({
  accounts,
  onPick,
}: {
  accounts: readonly AccountEntity[];
  onPick: (account: AccountEntity) => void;
}) {
  const { t } = useTranslation();
  const row = (account: AccountEntity) => (
    <LinkRow
      key={account.id}
      icon={account.offbudget ? 'insights' : 'accounts'}
      title={account.name}
      note={account.offbudget ? t('Outside the budget') : undefined}
      hasArrow={false}
      onClick={() => onPick(account)}
    />
  );
  const open = accounts
    .filter(account => !account.closed)
    .sort((a, b) => Number(a.offbudget) - Number(b.offbudget));
  const closed = accounts.filter(account => account.closed);
  return (
    <>
      {open.length > 0 && <PhoneCard>{open.map(row)}</PhoneCard>}
      {closed.length > 0 && (
        <Section title={t('Closed accounts')}>{closed.map(row)}</Section>
      )}
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <SectionLabel>{title}</SectionLabel>
      <PhoneCard>{children}</PhoneCard>
    </div>
  );
}

function NoneRow({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <PhoneCard>
      <LinkRow
        icon="close"
        iconColour={gw.muted}
        title={title}
        hasArrow={false}
        onClick={onPress}
      />
    </PhoneCard>
  );
}

function NothingFound({ words }: { words: string }) {
  return (
    <p style={{ margin: '12px 4px', color: gw.muted, textAlign: 'center' }}>
      {words}
    </p>
  );
}
