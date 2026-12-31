import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import {
  amountToInteger,
  currencyToAmount,
} from '@actual-app/core/shared/util';
import type { AccountEntity, PayeeEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';
import { v4 as uuidv4 } from 'uuid';

import { gw } from '#components/guapwise/tokens';
import { isUnassignedCategory } from '#components/guapwise/unassignedCategory';
import { MobileSheet } from '#components/mobile/MobileSheet';
import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useNavigate } from '#hooks/useNavigate';
import { usePayees } from '#hooks/usePayees';
import { useQuery } from '#hooks/useQuery';

const LAST_ACCOUNT_KEY = 'guapwise-quick-add-account';

type RecentRow = {
  payee: string | null;
  category: string | null;
  account: string;
};

/** What a payee was last used with: its category and account. */
export type PayeeHabit = { category: string | null; account: string };

/**
 * From recent transactions (newest first): the payees in the order they
 * were last used, and each one's latest category and account.
 */
export function readHabits(rows: readonly RecentRow[]) {
  const habits = new Map<string, PayeeHabit>();
  for (const row of rows) {
    if (row.payee && !habits.has(row.payee)) {
      habits.set(row.payee, { category: row.category, account: row.account });
    }
  }
  return habits;
}

/** The amount typed, in cents, or null when it isn't a number above 0. */
export function parseQuickAmount(text: string): number | null {
  const amount = currencyToAmount(text.trim());
  if (amount == null || !Number.isFinite(amount) || amount <= 0) {
    return null;
  }
  return amountToInteger(amount);
}

/** Payees to offer: matches for the text typed, or the most recent ones. */
export function suggestPayees(
  payees: readonly PayeeEntity[],
  recentIds: readonly string[],
  text: string,
  limit = 6,
): PayeeEntity[] {
  const usable = payees.filter(payee => !payee.transfer_acct);
  const needle = text.trim().toLowerCase();
  if (!needle) {
    const byId = new Map(usable.map(payee => [payee.id, payee]));
    return (
      recentIds
        .map(id => byId.get(id))
        .filter((payee): payee is PayeeEntity => payee != null)
        // Made by the app when an account is added, never a shop
        .filter(payee => payee.name !== 'Starting Balance')
        .slice(0, limit)
    );
  }
  const rank = new Map(recentIds.map((id, index) => [id, index]));
  return usable
    .filter(payee => payee.name.toLowerCase().includes(needle))
    .sort(
      (a, b) =>
        Number(!a.name.toLowerCase().startsWith(needle)) -
          Number(!b.name.toLowerCase().startsWith(needle)) ||
        (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity),
    )
    .slice(0, limit);
}

/**
 * Quick add, from the gold + on the phone bar: the amount first, then who
 * it was with. The category is guessed from that payee's last one and the
 * account from the last one used, so most entries are two taps and a save.
 */
export function QuickAddSheet() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const format = useFormat();
  const { data: accounts = [] } = useAccounts();
  const { data: payees = [] } = usePayees();
  const { data: categoryData } = useCategories();
  const { data: recent } = useQuery<RecentRow>(
    () =>
      q('transactions')
        .filter({ is_parent: false, tombstone: false })
        .orderBy({ date: 'desc' })
        .limit(400)
        .select(['payee', 'category', 'account']),
    [],
  );
  const habits = readHabits(recent ?? []);

  const openAccounts = accounts
    .filter((account: AccountEntity) => !account.closed)
    .sort((a, b) => Number(a.offbudget) - Number(b.offbudget));
  const groups = categoryData?.grouped ?? [];
  const incomeCategory = groups
    .find(group => group.is_income)
    ?.categories?.find(category => !category.hidden);

  const [isIncome, setIsIncome] = useState(false);
  const [amountText, setAmountText] = useState('');
  const [payeeText, setPayeeText] = useState('');
  const [payeeId, setPayeeId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(() =>
    localStorage.getItem(LAST_ACCOUNT_KEY),
  );
  const [date, setDate] = useState(monthUtils.currentDay());
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [lastAdded, setLastAdded] = useState<string | null>(null);

  const account =
    openAccounts.find(each => each.id === accountId) ?? openAccounts[0];
  const amount = parseQuickAmount(amountText);
  const suggestions = suggestPayees(payees, [...habits.keys()], payeeText);
  const exactPayee = payees.find(
    payee =>
      !payee.transfer_acct &&
      payee.name.toLowerCase() === payeeText.trim().toLowerCase(),
  );
  const chosenCategory =
    categoryId ?? (isIncome ? (incomeCategory?.id ?? null) : null);
  const canSave = amount != null && account != null && !isSaving;

  function pickPayee(payee: PayeeEntity) {
    setPayeeId(payee.id);
    setPayeeText(payee.name);
    const habit = habits.get(payee.id);
    if (habit) {
      setCategoryId(habit.category);
      if (openAccounts.some(each => each.id === habit.account)) {
        setAccountId(habit.account);
      }
    }
  }

  async function save(addAnother: boolean, close: () => void) {
    if (!canSave || amount == null || !account) {
      return;
    }
    setIsSaving(true);
    try {
      let payee = payeeId ?? exactPayee?.id ?? null;
      const name = payeeText.trim();
      if (!payee && name) {
        payee = await send('payee-create', { name });
      }
      await send('transactions-batch-update', {
        added: [
          {
            id: uuidv4(),
            account: account.id,
            date,
            amount: isIncome ? amount : -amount,
            payee,
            category: account.offbudget
              ? undefined
              : (chosenCategory ?? undefined),
            notes: notes.trim() || undefined,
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
          amount: format(isIncome ? amount : -amount, 'financial'),
          payee: name ? t('with {{name}}', { name }) : '',
        }).trim(),
      );
      setAmountText('');
      setPayeeText('');
      setPayeeId(null);
      setCategoryId(null);
      setNotes('');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <MobileSheet name="guapwise-quick-add" title={t('Add a transaction')}>
      {({ close }) => (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            padding: '0 16px 16px',
          }}
        >
          <div
            role="radiogroup"
            aria-label={t('Money out or in')}
            style={{
              display: 'flex',
              alignSelf: 'center',
              padding: 3,
              borderRadius: 999,
              background: gw.surfaceRaised,
              border: `1px solid ${gw.line}`,
            }}
          >
            <Toggle isOn={!isIncome} onPress={() => setIsIncome(false)}>
              <Trans>Spent</Trans>
            </Toggle>
            <Toggle isOn={isIncome} onPress={() => setIsIncome(true)}>
              <Trans>Received</Trans>
            </Toggle>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={labelStyle}>
              <Trans>Amount</Trans>
            </span>
            <input
              type="text"
              inputMode="decimal"
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user just tapped + to type an amount
              autoFocus
              placeholder="0.00"
              value={amountText}
              onChange={event => setAmountText(event.target.value)}
              style={{
                ...fieldStyle,
                fontVariantNumeric: 'tabular-nums',
                fontSize: 32,
                fontWeight: 700,
                textAlign: 'center',
                color: isIncome ? gw.green : gw.text,
              }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={labelStyle}>
              {isIncome ? <Trans>From</Trans> : <Trans>Paid to</Trans>}
            </span>
            <input
              type="text"
              value={payeeText}
              placeholder={t('Shop, person or company')}
              autoComplete="off"
              onChange={event => {
                setPayeeText(event.target.value);
                setPayeeId(null);
              }}
              style={fieldStyle}
            />
          </label>
          {suggestions.length > 0 && payeeId == null && (
            <div
              aria-label={t('Suggested payees')}
              style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}
            >
              {suggestions.map(payee => (
                <Chip key={payee.id} onPress={() => pickPayee(payee)}>
                  {payee.name}
                </Chip>
              ))}
            </div>
          )}

          {!account?.offbudget && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={labelStyle}>
                <Trans>Category</Trans>
              </span>
              <select
                value={chosenCategory ?? ''}
                onChange={event => setCategoryId(event.target.value || null)}
                style={fieldStyle}
              >
                <option value="">
                  <Trans>No category yet</Trans>
                </option>
                {groups
                  .filter(group => !group.hidden)
                  .sort((a, b) =>
                    isIncome ? Number(!a.is_income) - Number(!b.is_income) : 0,
                  )
                  .map(group => (
                    <optgroup
                      key={group.id}
                      label={group.is_income ? t('Inflow') : group.name}
                    >
                      {(group.categories ?? [])
                        .filter(category => !category.hidden)
                        .map(category => (
                          <option key={category.id} value={category.id}>
                            {isUnassignedCategory(category)
                              ? t('Unassigned')
                              : category.name}
                          </option>
                        ))}
                    </optgroup>
                  ))}
              </select>
            </label>
          )}

          <div style={{ display: 'flex', gap: 10 }}>
            <label
              style={{
                flex: 3,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                minWidth: 0,
              }}
            >
              <span style={labelStyle}>
                <Trans>Account</Trans>
              </span>
              <select
                value={account?.id ?? ''}
                onChange={event => setAccountId(event.target.value)}
                style={fieldStyle}
              >
                {openAccounts.map(each => (
                  <option key={each.id} value={each.id}>
                    {each.name}
                  </option>
                ))}
              </select>
            </label>
            <label
              style={{
                flex: 2,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                minWidth: 0,
              }}
            >
              <span style={labelStyle}>
                <Trans>Date</Trans>
              </span>
              <input
                type="date"
                value={date}
                onChange={event =>
                  setDate(event.target.value || monthUtils.currentDay())
                }
                style={fieldStyle}
              />
            </label>
          </div>

          <input
            type="text"
            value={notes}
            placeholder={t('Memo (optional)')}
            aria-label={t('Note')}
            onChange={event => setNotes(event.target.value)}
            style={fieldStyle}
          />

          {lastAdded && (
            <div
              role="status"
              style={{ color: gw.green, fontSize: 14, textAlign: 'center' }}
            >
              {lastAdded}
            </div>
          )}

          <div style={{ display: 'flex', gap: 10 }}>
            <ActionButton
              isDisabled={!canSave}
              onPress={() => void save(true, close)}
            >
              <Trans>Save and add another</Trans>
            </ActionButton>
            <ActionButton
              isPrimary
              isDisabled={!canSave}
              onPress={() => void save(false, close)}
            >
              <Trans>Save</Trans>
            </ActionButton>
          </div>
          <button
            type="button"
            onClick={() => {
              close();
              void navigate('/transactions/new');
            }}
            className={css({
              alignSelf: 'center',
              border: 0,
              background: 'transparent',
              color: gw.muted,
              font: 'inherit',
              fontSize: 13,
              textDecoration: 'underline',
              cursor: 'pointer',
            })}
          >
            <Trans>Need a split or a transfer? Open the full form</Trans>
          </button>
        </div>
      )}
    </MobileSheet>
  );
}

const labelStyle: CSSProperties = {
  fontSize: 13,
  color: gw.muted,
};

const fieldStyle: CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  minHeight: 44,
  padding: '8px 12px',
  borderRadius: 12,
  border: `1px solid ${gw.line}`,
  background: gw.surfaceRaised,
  color: gw.text,
  font: 'inherit',
  fontSize: 16,
  colorScheme: 'dark',
};

function Toggle({
  isOn,
  onPress,
  children,
}: {
  isOn: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={isOn}
      onClick={onPress}
      style={{
        minHeight: 34,
        padding: '0 18px',
        borderRadius: 999,
        border: 0,
        background: isOn ? gw.gold : 'transparent',
        color: isOn ? gw.onGold : gw.muted,
        font: 'inherit',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  );
}

function Chip({
  onPress,
  children,
}: {
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      style={{
        minHeight: 34,
        padding: '0 12px',
        borderRadius: 999,
        border: `1px solid ${gw.line}`,
        background: gw.tile,
        color: gw.text,
        font: 'inherit',
        fontSize: 14,
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  );
}

function ActionButton({
  isPrimary = false,
  isDisabled,
  onPress,
  children,
}: {
  isPrimary?: boolean;
  isDisabled: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={isDisabled}
      onClick={onPress}
      style={{
        flex: 1,
        minHeight: 48,
        borderRadius: 14,
        border: isPrimary ? 0 : `1px solid ${gw.line}`,
        background: isPrimary ? gw.gold : gw.surfaceRaised,
        color: isPrimary ? gw.onGold : gw.text,
        font: 'inherit',
        fontSize: 15,
        fontWeight: 600,
        opacity: isDisabled ? 0.5 : 1,
        cursor: isDisabled ? 'default' : 'pointer',
      }}
    >
      {children}
    </button>
  );
}
