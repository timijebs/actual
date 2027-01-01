import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import * as monthUtils from '@actual-app/core/shared/months';
import type { CategoryEntity } from '@actual-app/core/types/models';

import { useEnvelopeSheetValue } from '#components/budget/envelope/EnvelopeBudgetComponents';
import { FieldRow, TextRow } from '#components/guapwise/phone/FormRows';
import { PhoneIcon } from '#components/guapwise/phone/icons';
import {
  KEY_HEIGHT,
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
  Segments,
  WideButton,
} from '#components/guapwise/phone/ui';
import { splitEmoji } from '#components/guapwise/planUtils';
import { gw } from '#components/guapwise/tokens';
import { isUnassignedCategory } from '#components/guapwise/unassignedCategory';
import { useFx } from '#components/guapwise/useCurrency';
import { useQuickAdd } from '#components/guapwise/useQuickAdd';
import type { QuickAddKind } from '#components/guapwise/useQuickAdd';
import { useFormat } from '#hooks/useFormat';
import { useLocale } from '#hooks/useLocale';
import { useNavigate } from '#hooks/useNavigate';
import { SheetNameProvider } from '#hooks/useSheetName';
import { envelopeBudget } from '#spreadsheet/bindings';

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
  const { places } = useKeypadDecimals();
  const fx = useFx();
  const [sum, setSum] = useState(() => startSum(0));
  const [picking, setPicking] = useState<Picking>(null);
  const [lastAdded, setLastAdded] = useState<string | null>(null);
  const amount = sumValue(sum, places);
  const {
    kind,
    setKind,
    isTransfer,
    signed,
    payees,
    habits,
    recentPayeeIds,
    payeeText,
    pickPayee,
    typePayee,
    categories,
    category,
    takesCategory,
    setCategoryId,
    openAccounts,
    account,
    setAccountId,
    toAccount,
    setToAccountId,
    arrives,
    date,
    setDate,
    memo,
    setMemo,
    canSave,
    save: saveIt,
    startNext,
  } = useQuickAdd({ amount, startAccountId });
  const currencyCode = fx.currencyOf(account?.id)?.code;
  const nameOf = (each: CategoryEntity) =>
    isUnassignedCategory(each) ? t('Unassigned') : each.name;

  async function save(addAnother: boolean, close: () => void) {
    const added = await saveIt();
    if (added == null) {
      return;
    }
    if (!addAnother) {
      close();
      return;
    }
    setLastAdded(added);
    setSum(startSum(0));
    startNext();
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
                categories={categories}
                onPick={payee => {
                  pickPayee(payee);
                  setPicking(null);
                }}
                onPickNew={name => {
                  typePayee(name);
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

  const suggestions = suggestPayees(payees, recentPayeeIds, '');

  return (
    <PhoneSheet
      name="guapwise-quick-add"
      title={t('Add a transaction')}
      isTitleHidden
    >
      {({ close }) => (
        <>
          <div style={{ display: 'flex', gap: 8 }}>
            <Segments<QuickAddKind>
              label={t('Money out, in or moved')}
              options={[
                ['spent', t('Spent')],
                ['received', t('Received')],
                ['transfer', t('Transfer')],
              ]}
              value={kind}
              onChange={setKind}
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
                {arrives && (
                  <TextRow
                    icon="accounts"
                    label={t('Arrived, in {{currency}}', {
                      currency: arrives.code,
                    })}
                    inputMode="decimal"
                    value={arrives.text}
                    placeholder={arrives.guess && `≈ ${arrives.guess}`}
                    onChange={arrives.setText}
                  />
                )}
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
              currencyCode={currencyCode}
              onEnter={() => void save(false, close)}
            >
              <IconButton
                icon="plus"
                label={t('Save and add another')}
                disabled={!canSave}
                onClick={() => void save(true, close)}
                style={{
                  width: 54,
                  height: KEY_HEIGHT,
                  borderRadius: 17,
                  background: gw.surfaceRaised,
                }}
              />
              <WideButton
                isPrimary
                disabled={!canSave}
                onClick={() => void save(false, close)}
                style={{ padding: 0, minHeight: 0 }}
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
export function LeftAfter({
  category,
  change,
  size = 13.5,
}: {
  category: CategoryEntity;
  change: number;
  size?: number;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const balance =
    useEnvelopeSheetValue(envelopeBudget.catBalance(category.id)) ?? 0;
  const left = balance + change;
  const { label } = splitEmoji(category.name);
  return (
    <Money size={size} weight={500} colour={left < 0 ? gw.red : gw.muted}>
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
