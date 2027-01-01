import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import { convertAmount } from '@actual-app/core/shared/guapwise-currency';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity, PayeeEntity } from '@actual-app/core/types/models';
import { v4 as uuidv4 } from 'uuid';

import { usePayeeHabits } from '#components/guapwise/phone/usePayeeHabits';
import { isUnassignedCategory } from '#components/guapwise/unassignedCategory';
import { formatIn, useFx } from '#components/guapwise/useCurrency';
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
  const incomeCategories = (
    categoryData?.grouped.find(group => group.is_income)?.categories ?? []
  ).filter(category => !category.hidden);
  // "Starting Balances" only holds what accounts opened with
  const incomeCategory =
    incomeCategories.find(isUnassignedCategory) ??
    incomeCategories.find(category => category.name !== 'Starting Balances');

  const [kind, setKind] = useState<QuickAddKind>('spent');
  const [payeeText, setPayeeText] = useState('');
  const [payeeId, setPayeeId] = useState<string | null>(null);
  // What was picked by hand; undefined follows the payee's last payment, so
  // choosing a payee afterwards never undoes a choice
  const [pickedCategoryId, setCategoryId] = useState<string | null | undefined>(
    undefined,
  );
  const [pickedAccountId, setAccountId] = useState<string | null>(
    startAccountId ?? null,
  );
  const [lastAccountId, setLastAccountId] = useState(() =>
    localStorage.getItem(LAST_ACCOUNT_KEY),
  );
  const [toAccountId, setToAccountId] = useState<string | null>(null);
  const [date, setDate] = useState(monthUtils.currentDay());
  const [memo, setMemo] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const fx = useFx();
  const [arrivedText, setArrivedText] = useState('');

  const exactPayee = payees.find(
    payee =>
      !payee.transfer_acct &&
      payee.name.toLowerCase() === payeeText.trim().toLowerCase(),
  );
  const isTransfer = kind === 'transfer';
  // Nobody spends money at the one who pays the salary
  const comesIn = (payee: string) =>
    categoryData?.list.find(each => each.id === habits.get(payee)?.category)
      ?.is_income === true;
  const recent = [...habits.keys()];
  const recentPayeeIds =
    kind === 'received'
      ? [...recent.filter(comesIn), ...recent.filter(id => !comesIn(id))]
      : recent.filter(id => !comesIn(id));
  // A name typed in full counts as picking it
  const habit = isTransfer
    ? undefined
    : habits.get(payeeId ?? exactPayee?.id ?? '');
  const accountOf = (id: string | null | undefined) =>
    openAccounts.find(each => each.id === id);
  const account =
    accountOf(pickedAccountId) ??
    accountOf(habit?.account) ??
    accountOf(lastAccountId) ??
    openAccounts[0];
  const toAccount = openAccounts.find(
    each => each.id === toAccountId && each.id !== account?.id,
  );
  const signed = kind === 'received' ? amount : -amount;
  // Between two currencies the bank decides what arrives: today's rate is
  // only a guess, which the typed amount replaces
  const fromCode = fx.currencyOf(account?.id)?.code ?? fx.base;
  const toCode = fx.currencyOf(toAccount?.id)?.code ?? fx.base;
  const isExchange =
    isTransfer && account != null && toAccount != null && fromCode !== toCode;
  const fromRate = isExchange ? fx.rateOn(account.id, date) : null;
  const toRate = isExchange ? fx.rateOn(toAccount.id, date) : null;
  const typedArrived = Math.abs(format.fromEdit(arrivedText, 0) ?? 0);
  const arrives = isExchange
    ? {
        code: toCode,
        guess:
          fromRate != null && toRate != null && amount > 0
            ? formatIn(convertAmount(amount, fromRate, toRate), toCode)
            : '',
        text: arrivedText,
        setText: setArrivedText,
      }
    : null;
  // Money that leaves the budget needs a category; between two accounts on
  // the same side it only changes place
  const takesCategory =
    account != null &&
    !account.offbudget &&
    (!isTransfer || (toAccount != null && !!toAccount.offbudget));
  const categoryOf = (id: string | null | undefined) =>
    categoryData?.list.find(each => each.id === id);
  const isShown = (id: string | null | undefined) =>
    categoryData?.grouped.some(
      group =>
        !group.hidden &&
        group.categories?.some(each => each.id === id && !each.hidden),
    );
  const usualCategory = isShown(habit?.category)
    ? categoryOf(habit?.category)
    : undefined;
  // A shop's money back goes where its spending went, but nothing is ever
  // spent from an income category
  const suggestedCategory =
    kind === 'received'
      ? (usualCategory ?? incomeCategory)
      : usualCategory?.is_income
        ? undefined
        : usualCategory;
  const category = !takesCategory
    ? undefined
    : pickedCategoryId === undefined
      ? suggestedCategory
      : categoryOf(pickedCategoryId);
  const canSave =
    amount > 0 &&
    account != null &&
    (!isTransfer || toAccount != null) &&
    !isSaving;

  /** Its category and account from last time come along with it. */
  function pickPayee(payee: PayeeEntity) {
    setPayeeId(payee.id);
    setPayeeText(payee.name);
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
      const transaction = {
        id: uuidv4(),
        account: account.id,
        date,
        amount: signed,
        payee,
        category: category?.id,
        notes: memo?.trim() || undefined,
        cleared: false,
      };
      if (isExchange && typedArrived > 0) {
        await send('guapwise/transfer-add', {
          transaction,
          arrived: typedArrived,
        });
      } else {
        await send('transactions-batch-update', {
          added: [transaction],
          learnCategories: true,
        });
      }
      localStorage.setItem(LAST_ACCOUNT_KEY, account.id);
      setLastAccountId(account.id);
      return t('Added {{amount}} {{payee}}', {
        amount: fx.currencyOf(account.id)
          ? formatIn(signed, fromCode)
          : format(signed, 'financial'),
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
    setCategoryId(undefined);
    setMemo(null);
    setArrivedText('');
  }

  return {
    kind,
    setKind: (next: QuickAddKind) => {
      setKind(next);
      setCategoryId(undefined);
    },
    isTransfer,
    signed,
    payees,
    habits,
    /** Who to offer first, the latest one on top. */
    recentPayeeIds,
    payeeText,
    exactPayee,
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
    /** What arrives, when the two accounts hold different currencies. */
    arrives,
    date,
    setDate,
    memo,
    setMemo,
    canSave,
    save,
    startNext,
  };
}
