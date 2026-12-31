import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity, PayeeEntity } from '@actual-app/core/types/models';
import { v4 as uuidv4 } from 'uuid';

import { usePayeeHabits } from '#components/guapwise/phone/usePayeeHabits';
import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { usePayees } from '#hooks/usePayees';

const LAST_ACCOUNT_KEY = 'guapwise-quick-add-account';

export type QuickAddKind = 'spent' | 'received' | 'transfer';

/**
 * The gold +, on the phone and on the laptop: everything about the payment
 * but its amount, which each screen types in its own way. The category comes
 * from the payee's last payment and the account from the last one used.
 */
export function useQuickAdd({
  amount,
  startAccountId,
}: {
  /** In integer cents, never below zero. */
  amount: number;
  startAccountId?: string;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const { data: accounts = [] } = useAccounts();
  const { data: payees = [] } = usePayees();
  const { data: categoryData } = useCategories();
  const habits = usePayeeHabits();

  const openAccounts = accounts
    .filter((account: AccountEntity) => !account.closed)
    .sort((a, b) => Number(a.offbudget) - Number(b.offbudget));
  const incomeCategory = categoryData?.grouped
    .find(group => group.is_income)
    ?.categories?.find(category => !category.hidden);

  const [kind, setKind] = useState<QuickAddKind>('spent');
  const [payeeText, setPayeeText] = useState('');
  const [payeeId, setPayeeId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(
    () => startAccountId ?? localStorage.getItem(LAST_ACCOUNT_KEY),
  );
  const [toAccountId, setToAccountId] = useState<string | null>(null);
  const [date, setDate] = useState(monthUtils.currentDay());
  const [memo, setMemo] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const account =
    openAccounts.find(each => each.id === accountId) ?? openAccounts[0];
  const toAccount = openAccounts.find(
    each => each.id === toAccountId && each.id !== account?.id,
  );
  const signed = kind === 'received' ? amount : -amount;
  const exactPayee = payees.find(
    payee =>
      !payee.transfer_acct &&
      payee.name.toLowerCase() === payeeText.trim().toLowerCase(),
  );
  const isTransfer = kind === 'transfer';
  // Money that leaves the budget needs a category; between two accounts on
  // the same side it only changes place
  const takesCategory =
    account != null &&
    !account.offbudget &&
    (!isTransfer || (toAccount != null && !!toAccount.offbudget));
  const chosenCategoryId = takesCategory
    ? (categoryId ??
      (kind === 'received' ? (incomeCategory?.id ?? null) : null))
    : null;
  const category = categoryData?.list.find(
    each => each.id === chosenCategoryId,
  );
  const canSave =
    amount > 0 &&
    account != null &&
    (!isTransfer || toAccount != null) &&
    !isSaving;

  /** Takes over the category and account this payee was last used with. */
  function pickPayee(payee: PayeeEntity) {
    setPayeeId(payee.id);
    setPayeeText(payee.name);
    const habit = habits.get(payee.id);
    if (habit) {
      setCategoryId(habit.category);
      // Opened from an account, it stays with that account
      if (
        !startAccountId &&
        openAccounts.some(each => each.id === habit.account)
      ) {
        setAccountId(habit.account);
      }
    }
  }

  /** A name typed by hand: a new payee, or one that is already there. */
  function typePayee(name: string) {
    setPayeeId(null);
    setPayeeText(name);
  }

  /** Saves it and says what was added, or null when it couldn't. */
  async function save(): Promise<string | null> {
    if (!canSave || !account) {
      return null;
    }
    setIsSaving(true);
    try {
      const name = payeeText.trim();
      let payee: string | null = null;
      if (isTransfer) {
        payee =
          payees.find(each => each.transfer_acct === toAccount?.id)?.id ?? null;
        if (!payee) return null;
      } else {
        payee = payeeId ?? exactPayee?.id ?? null;
        if (!payee && name) {
          payee = await send('payee-create', { name });
        }
      }
      await send('transactions-batch-update', {
        added: [
          {
            id: uuidv4(),
            account: account.id,
            date,
            amount: signed,
            payee,
            category: chosenCategoryId ?? undefined,
            notes: memo?.trim() || undefined,
            cleared: false,
          },
        ],
        learnCategories: true,
      });
      localStorage.setItem(LAST_ACCOUNT_KEY, account.id);
      return t('Added {{amount}} {{payee}}', {
        amount: format(signed, 'financial'),
        payee: isTransfer
          ? t('to {{name}}', { name: toAccount?.name })
          : name
            ? t('with {{name}}', { name })
            : '',
      }).trim();
    } finally {
      setIsSaving(false);
    }
  }

  /** Ready for the next payment, on the same day and account. */
  function startNext() {
    setPayeeText('');
    setPayeeId(null);
    setCategoryId(null);
    setMemo(null);
  }

  return {
    kind,
    setKind: (next: QuickAddKind) => {
      setKind(next);
      setCategoryId(null);
    },
    isTransfer,
    signed,
    payees,
    habits,
    payeeText,
    exactPayee,
    isPayeePicked: payeeId != null,
    pickPayee,
    typePayee,
    categories: categoryData?.list ?? [],
    category,
    takesCategory,
    setCategoryId,
    openAccounts,
    account,
    setAccountId,
    toAccount,
    setToAccountId,
    date,
    setDate,
    memo,
    setMemo,
    canSave,
    save,
    startNext,
  };
}
