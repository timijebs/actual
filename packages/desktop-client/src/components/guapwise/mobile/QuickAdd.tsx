import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import type {
  AccountEntity,
  CategoryEntity,
  PayeeEntity,
} from '@actual-app/core/types/models';
import { v4 as uuidv4 } from 'uuid';

import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { PhoneIcon } from '#components/guapwise/phone/icons';
import type { PhoneIconName } from '#components/guapwise/phone/icons';
import {
  Keypad,
  KeypadAmount,
  useKeypadDecimals,
} from '#components/guapwise/phone/Keypad';
import { startSum, sumValue } from '#components/guapwise/phone/keypadSum';
import { suggestPayees } from '#components/guapwise/phone/payeeHabits';
import { PhoneSheet } from '#components/guapwise/phone/PhoneSheet';
import {
  AccountPicker,
  CategoryPicker,
  PayeePicker,
} from '#components/guapwise/phone/Pickers';
import {
  chipRow,
  IconButton,
  Money,
  PhoneCard,
  PhoneChip,
  phoneRowClass,
  pressable,
  Segments,
  WideButton,
} from '#components/guapwise/phone/ui';
import { usePayeeHabits } from '#components/guapwise/phone/usePayeeHabits';
import { splitEmoji } from '#components/guapwise/planUtils';
import { gw } from '#components/guapwise/tokens';
import { isUnassignedCategory } from '#components/guapwise/unassignedCategory';
import { useFx } from '#components/guapwise/useCurrency';
import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useLocale } from '#hooks/useLocale';
import { useNavigate } from '#hooks/useNavigate';
import { usePayees } from '#hooks/usePayees';
import { SheetNameProvider } from '#hooks/useSheetName';
import { envelopeBudget } from '#spreadsheet/bindings';

const LAST_ACCOUNT_KEY = 'guapwise-quick-add-account';

type Kind = 'spent' | 'received' | 'transfer';
type Picking = 'payee' | 'category' | 'account' | 'toAccount' | null;

/**
 * The gold +: the amount first, on GuapWise's own keypad, then who it was
 * with. The category comes from that payee's last one and the account from
 * the last one used, so most entries are an amount, one tap and Save.
 */
export function QuickAddSheet({
  accountId: startAccountId,
}: {
  accountId?: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const format = useFormat();
  const { places } = useKeypadDecimals();
  const fx = useFx();
  const { data: accounts = [] } = useAccounts();
  const { data: payees = [] } = usePayees();
  const { data: categoryData } = useCategories();
  const habits = usePayeeHabits();

  const openAccounts = accounts
    .filter((account: AccountEntity) => !account.closed)
    .sort((a, b) => Number(a.offbudget) - Number(b.offbudget));
  const groups = categoryData?.grouped ?? [];
  const incomeCategory = groups
    .find(group => group.is_income)
    ?.categories?.find(category => !category.hidden);

  const [kind, setKind] = useState<Kind>('spent');
  const [sum, setSum] = useState(() => startSum(0));
  const [payeeText, setPayeeText] = useState('');
  const [payeeId, setPayeeId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(
    () => startAccountId ?? localStorage.getItem(LAST_ACCOUNT_KEY),
  );
  const [toAccountId, setToAccountId] = useState<string | null>(null);
  const [date, setDate] = useState(monthUtils.currentDay());
  const [memo, setMemo] = useState<string | null>(null);
  const [picking, setPicking] = useState<Picking>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [lastAdded, setLastAdded] = useState<string | null>(null);

  const account =
    openAccounts.find(each => each.id === accountId) ?? openAccounts[0];
  const toAccount = openAccounts.find(
    each => each.id === toAccountId && each.id !== account?.id,
  );
  const amount = sumValue(sum, places);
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
  const currencyCode = fx.currencyOf(account?.id)?.code;
  const nameOf = (each: CategoryEntity) =>
    isUnassignedCategory(each) ? t('Unassigned') : each.name;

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
    setPicking(null);
  }

  async function save(addAnother: boolean, close: () => void) {
    if (!canSave || !account) {
      return;
    }
    setIsSaving(true);
    try {
      const name = payeeText.trim();
      let payee: string | null = null;
      if (isTransfer) {
        payee =
          payees.find(each => each.transfer_acct === toAccount?.id)?.id ?? null;
        if (!payee) return;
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
      if (!addAnother) {
        close();
        return;
      }
      setLastAdded(
        t('Added {{amount}} {{payee}}', {
          amount: format(signed, 'financial'),
          payee: isTransfer
            ? t('to {{name}}', { name: toAccount?.name })
            : name
              ? t('with {{name}}', { name })
              : '',
        }).trim(),
      );
      setSum(startSum(0));
      setPayeeText('');
      setPayeeId(null);
      setCategoryId(null);
      setMemo(null);
    } finally {
      setIsSaving(false);
    }
  }

  /** The full form, with what is already filled in here. */
  function openFullForm(close: () => void) {
    const params = new URLSearchParams();
    if (amount > 0) params.set('amount', String(-signed / 10 ** places));
    if (payeeText.trim()) params.set('payee', payeeText.trim());
    if (account) params.set('account', account.name);
    if (category) params.set('category', category.name);
    if (memo?.trim()) params.set('notes', memo.trim());
    params.set('date', date);
    close();
    void navigate(`/transactions/new?${params.toString()}`);
  }

  if (picking) {
    const titles = {
      payee: kind === 'received' ? t('Who is it from?') : t('Who did you pay?'),
      category: t('Choose a category'),
      account: isTransfer ? t('From which account?') : t('Which account?'),
      toAccount: t('To which account?'),
    };
    return (
      <PhoneSheet name="guapwise-quick-add" title={titles[picking]} isTall>
        {() => (
          <>
            {picking === 'payee' && (
              <PayeePicker
                text={payeeText}
                payees={payees}
                habits={habits}
                categories={categoryData?.list ?? []}
                onPick={pickPayee}
                onPickNew={name => {
                  setPayeeId(null);
                  setPayeeText(name);
                  setPicking(null);
                }}
              />
            )}
            {picking === 'category' && (
              <CategoryPicker
                month={monthUtils.monthFromDate(date)}
                isIncomeFirst={kind === 'received'}
                onPick={picked => {
                  setCategoryId(picked.id);
                  setPicking(null);
                }}
                onPickNone={() => {
                  setCategoryId(null);
                  setPicking(null);
                }}
              />
            )}
            {(picking === 'account' || picking === 'toAccount') && (
              <AccountPicker
                accounts={openAccounts.filter(
                  each => picking === 'account' || each.id !== account?.id,
                )}
                onPick={each => {
                  if (picking === 'account') setAccountId(each.id);
                  else setToAccountId(each.id);
                  setPicking(null);
                }}
              />
            )}
            <div style={{ position: 'sticky', bottom: 0, display: 'flex' }}>
              <WideButton onClick={() => setPicking(null)}>
                <Trans>Back</Trans>
              </WideButton>
            </div>
          </>
        )}
      </PhoneSheet>
    );
  }

  const suggestions = suggestPayees(payees, [...habits.keys()], '');

  return (
    <PhoneSheet
      name="guapwise-quick-add"
      title={t('Add a transaction')}
      isTitleHidden
    >
      {({ close }) => (
        <>
          <div style={{ display: 'flex', gap: 8 }}>
            <Segments<Kind>
              label={t('Money out, in or moved')}
              options={[
                ['spent', t('Spent')],
                ['received', t('Received')],
                ['transfer', t('Transfer')],
              ]}
              value={kind}
              onChange={next => {
                setKind(next);
                setCategoryId(null);
              }}
            />
            <IconButton icon="close" label={t('Close')} onClick={close} />
          </div>

          <div>
            <KeypadAmount
              sum={sum}
              currencyCode={currencyCode}
              colour={
                amount === 0
                  ? gw.muted
                  : kind === 'received'
                    ? gw.green
                    : gw.text
              }
            />
            <div
              role="status"
              style={{
                minHeight: 18,
                marginTop: -14,
                textAlign: 'center',
                fontSize: 13.5,
                color: gw.muted,
              }}
            >
              {sum.op ? null : lastAdded && amount === 0 ? (
                <span style={{ color: gw.green }}>{lastAdded}</span>
              ) : category && !category.is_income ? (
                <SheetNameProvider
                  name={monthUtils.sheetForMonth(
                    monthUtils.monthFromDate(date),
                  )}
                >
                  <LeftAfter
                    category={category}
                    change={fx.toBase(account?.id, signed)}
                  />
                </SheetNameProvider>
              ) : null}
            </div>
          </div>

          {!isTransfer && payeeText === '' && suggestions.length > 0 && (
            <div
              className={chipRow}
              role="group"
              aria-label={t('Suggested payees')}
            >
              {suggestions.map(payee => (
                <PhoneChip key={payee.id} onClick={() => pickPayee(payee)}>
                  {payee.name}
                </PhoneChip>
              ))}
            </div>
          )}

          <PhoneCard>
            {isTransfer ? (
              <>
                <FieldRow
                  icon="accounts"
                  label={t('From')}
                  value={account?.name}
                  onPress={() => setPicking('account')}
                />
                <FieldRow
                  icon="move"
                  label={t('To')}
                  value={toAccount?.name}
                  placeholder={t('Choose an account')}
                  onPress={() => setPicking('toAccount')}
                />
              </>
            ) : (
              <FieldRow
                icon="shop"
                label={kind === 'received' ? t('From') : t('Paid to')}
                value={payeeText}
                placeholder={t('Shop, person or company')}
                onPress={() => setPicking('payee')}
              />
            )}
            {takesCategory && (
              <FieldRow
                icon="tag"
                emoji={category ? splitEmoji(category.name).emoji : null}
                label={t('Category')}
                value={category ? splitEmoji(nameOf(category)).label : ''}
                placeholder={t('No category yet')}
                onPress={() => setPicking('category')}
              />
            )}
            {!isTransfer && (
              <FieldRow
                icon="accounts"
                label={t('Account')}
                value={account?.name}
                onPress={() => setPicking('account')}
              />
            )}
            {memo != null && (
              <label
                className={phoneRowClass}
                style={{ minHeight: 50, padding: '4px 0' }}
              >
                <span style={{ color: gw.muted }}>
                  <PhoneIcon name="note" size={19} />
                </span>
                <input
                  type="text"
                  // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just tapped "Add a memo"
                  autoFocus
                  value={memo}
                  placeholder={t('Memo')}
                  aria-label={t('Memo')}
                  onChange={event => setMemo(event.target.value)}
                  style={{ ...inputStyle, flex: 1 }}
                />
              </label>
            )}
          </PhoneCard>

          <div className={chipRow}>
            <DateChip date={date} onChange={setDate} />
            {memo == null && (
              <PhoneChip onClick={() => setMemo('')}>
                <Trans>Add a memo</Trans>
              </PhoneChip>
            )}
            {!isTransfer && (
              <PhoneChip onClick={() => openFullForm(close)}>
                <Trans>Split or more</Trans>
              </PhoneChip>
            )}
          </div>

          <div
            style={{
              position: 'sticky',
              bottom: -16,
              margin: '0 -16px -16px',
              padding: '4px 16px 16px',
              background: gw.page,
            }}
          >
            <Keypad
              sum={sum}
              onChange={setSum}
              onEnter={() => void save(false, close)}
            >
              <IconButton
                icon="plus"
                label={t('Save and add another')}
                disabled={!canSave}
                onClick={() => void save(true, close)}
                style={{
                  width: 54,
                  height: 54,
                  borderRadius: 17,
                  background: gw.surfaceRaised,
                }}
              />
              <WideButton
                isPrimary
                disabled={!canSave}
                onClick={() => void save(false, close)}
                style={{ padding: 0 }}
              >
                <Trans>Save</Trans>
              </WideButton>
            </Keypad>
          </div>
        </>
      )}
    </PhoneSheet>
  );
}

/** "€42.00 left in Groceries": what this payment does to its category. */
function LeftAfter({
  category,
  change,
}: {
  category: CategoryEntity;
  change: number;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const balance =
    useEnvelopeSheetValue(envelopeBudget.catBalance(category.id)) ?? 0;
  const left = balance + change;
  const { label } = splitEmoji(category.name);
  return (
    <Money size={13.5} weight={500} colour={left < 0 ? gw.red : gw.muted}>
      {left < 0
        ? t('{{amount}} over in {{name}}', {
            amount: format(-left, 'financial'),
            name: label,
          })
        : t('{{amount}} left in {{name}}', {
            amount: format(left, 'financial'),
            name: label,
          })}
    </Money>
  );
}

function FieldRow({
  icon,
  emoji,
  label,
  value,
  placeholder,
  onPress,
}: {
  icon: PhoneIconName;
  emoji?: string | null;
  label: string;
  value?: string;
  placeholder?: string;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={`${pressable} ${phoneRowClass}`}
      style={{ minHeight: 50, padding: '4px 0' }}
    >
      <span
        aria-hidden="true"
        style={{ width: 20, textAlign: 'center', color: gw.muted }}
      >
        {emoji ?? <PhoneIcon name={icon} size={19} />}
      </span>
      <span style={{ color: gw.muted, fontSize: 15 }}>{label}</span>{' '}
      <span
        style={{
          flex: 1,
          minWidth: 0,
          textAlign: 'right',
          fontSize: 16,
          fontWeight: value ? 600 : 400,
          color: value ? gw.text : gw.muted,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {value || placeholder}
      </span>
      <span style={{ color: gw.muted }}>
        <PhoneIcon name="right" size={16} />
      </span>
    </button>
  );
}

const inputStyle = {
  minWidth: 0,
  border: 0,
  outline: 'none',
  background: 'transparent',
  color: gw.text,
  font: 'inherit',
  // Smaller text makes an iPhone zoom in on the field
  fontSize: 16,
} as const;

/** The date in words; the phone's own calendar opens over it. */
function DateChip({
  date,
  onChange,
}: {
  date: string;
  onChange: (date: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const today = monthUtils.currentDay();
  const label =
    date === today
      ? t('Today')
      : date === monthUtils.subDays(today, 1)
        ? t('Yesterday')
        : monthUtils.format(
            date,
            date.slice(0, 4) === today.slice(0, 4) ? 'EEE d MMM' : 'd MMM yyyy',
            locale,
          );
  return (
    <label
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        flexShrink: 0,
        height: 40,
        padding: '0 14px',
        borderRadius: 13,
        background: gw.surface,
        fontSize: 14,
        fontWeight: 600,
        whiteSpace: 'nowrap',
      }}
    >
      <span style={{ color: gw.gold }}>
        <PhoneIcon name="calendar" size={17} />
      </span>
      <span aria-hidden="true">{label}</span>
      <input
        type="date"
        aria-label={t('Date')}
        value={date}
        onChange={event =>
          onChange(event.target.value || monthUtils.currentDay())
        }
        onClick={event => {
          try {
            event.currentTarget.showPicker();
          } catch {
            // Older browsers open it by themselves
          }
        }}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          opacity: 0,
          fontSize: 16,
          colorScheme: 'dark',
        }}
      />
    </label>
  );
}
